// Sqrap's Postgres database (Neon): one shared pool plus small query helpers.
// Server-only: import it from Next server code or plain `node scripts/*.js`,
// never from client components (app/Sqrap.jsx, lib/sqrap.js).
//
// Rows come back with snake_case columns as stored. Helpers take camelCase
// fields. JSON columns (palette, detail) accept objects and are stored as text.
// SQL uses `@name` placeholders, rewritten to `$n` for node-postgres.
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { normalizeDomain } from "./domain.js";
import { AGENT_IMAGE_STATUS } from "./taxonomy.js";

// Local working files (logs, pipeline scratch). Resolved at runtime;
// turbopackIgnore keeps Next from tracing the whole project for it.
export const dataDir = path.resolve(/*turbopackIgnore: true*/ (process.env.SQRAP_DATA_DIR ?? process.env.JETHRO_DATA_DIR) || "data");

// count(*) and other bigints come back as numbers, not strings.
pg.types.setTypeParser(20, (v) => Number.parseInt(v, 10));

// Created on first use, not at import: `next build` loads every route module to
// collect page data and must not need a database. One pool survives dev hot reloads.
function open() {
  // Neon's URLs say sslmode=require; pg treats that as verify-full and warns, so say it.
  const connectionString = process.env.DATABASE_URL?.replace(/sslmode=require\b/, "sslmode=verify-full");
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  // allowExitOnIdle lets `node scripts/*.js` exit without closing the pool.
  const pool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 10000, allowExitOnIdle: true });
  if (process.env.VERCEL) attachDatabasePool(pool);
  return pool;
}
export const pool = () => (globalThis.__sqrapPool ??= open());

const txStore = new AsyncLocalStorage();

// Rewrites `@name` placeholders to `$1..$n`. A name used twice gets one slot.
// `::` casts and quoted strings are left alone.
function compile(sql, params = {}) {
  if (Array.isArray(params)) return { text: sql, values: params };
  const slots = new Map();
  const values = [];
  const text = sql.replace(/'(?:[^']|'')*'|(?<![@\w])@([A-Za-z_]\w*)/g, (m, name) => {
    if (!name) return m;
    if (!(name in params)) throw new Error(`Missing SQL parameter @${name}`);
    if (!slots.has(name)) { values.push(params[name]); slots.set(name, values.length); }
    return `$${slots.get(name)}`;
  });
  return { text, values };
}

// Runs one statement on the current transaction's client, or the pool.
export async function query(sql, params) {
  const { text, values } = compile(sql, params);
  const conn = txStore.getStore()?.client ?? pool();
  // No values: the simple protocol, which also runs multi-statement scripts.
  return values.length ? conn.query(text, values) : conn.query(text);
}
export const all = async (sql, params) => (await query(sql, params)).rows;
export const get = async (sql, params) => (await query(sql, params)).rows[0];
// The first column of the first row.
export const value = async (sql, params) => {
  const row = await get(sql, params);
  return row ? Object.values(row)[0] : undefined;
};
export const run = async (sql, params) => (await query(sql, params)).rowCount;

// Runs `fn` in a transaction. Every query/all/get/run inside it (however deep)
// uses the transaction's client; a nested tx() joins the outer one.
export async function tx(fn) {
  if (txStore.getStore()) return fn();
  const client = await pool().connect();
  const after = [];
  let result;
  try {
    await client.query("BEGIN");
    result = await txStore.run({ client, after }, fn);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  for (const hook of after) await hook();
  return result;
}

export const inTx = () => !!txStore.getStore();

// Runs `fn` once the surrounding transaction has committed (never when it
// rolls back), or right away outside one: for effects the outside world sees.
export async function afterCommit(fn) {
  const store = txStore.getStore();
  if (store) store.after.push(fn);
  else await fn();
}

const now = () => new Date().toISOString();
const json = (v) => (v == null || typeof v === "string" ? v ?? null : JSON.stringify(v));

export { normalizeDomain };

/* ---------- Sites ---------- */

const SITE_FIELDS = {
  url: "url", name: "name", tagline: "tagline", description: "description",
  industry: "industry", country: "country", language: "language", status: "status",
  quality: "quality", qualityNotes: "quality_notes", source: "source", sourceRef: "source_ref",
  toneA: "tone_a", toneB: "tone_b", palette: "palette", discoveredAt: "discovered_at",
  capturedAt: "captured_at", judgedAt: "judged_at", approvedAt: "approved_at",
  attempts: "attempts", lastError: "last_error", ycBatch: "yc_batch", ycUrl: "yc_url",
};

// Inserts a site, or updates the given fields of the site with the same domain.
// Returns the stored row.
export async function upsertSite(fields) {
  const domain = normalizeDomain(fields.domain);
  const cols = {};
  for (const [key, col] of Object.entries(SITE_FIELDS)) {
    if (fields[key] !== undefined) cols[col] = col === "palette" ? json(fields[key]) : fields[key];
  }
  cols.updated_at = now();
  const row = { id: randomUUID(), domain, discovered_at: now(), ...cols };
  const names = Object.keys(row);
  const sets = Object.keys(cols).map((c) => `${c} = excluded.${c}`).join(", ");
  return get(`
    INSERT INTO sites (${names.join(", ")}) VALUES (${names.map((c) => "@" + c).join(", ")})
    ON CONFLICT (domain) DO UPDATE SET ${sets}
    RETURNING *`, row);
}

export function getSite(id) {
  return get("SELECT * FROM sites WHERE id = @id", { id });
}

export function getSiteByDomain(domain) {
  return get("SELECT * FROM sites WHERE domain = @domain", { domain: normalizeDomain(domain) });
}

// The subset of `refs` already stored as some site's source_ref.
export async function knownSourceRefs(refs) {
  const rows = await all("SELECT source_ref FROM sites WHERE source_ref = ANY(@refs)", { refs });
  return new Set(rows.map((r) => r.source_ref));
}

// The subset of `domains` some site already has.
export async function knownDomains(domains) {
  const rows = await all("SELECT domain FROM sites WHERE domain = ANY(@domains)", { domains: domains.map(normalizeDomain) });
  return new Set(rows.map((r) => r.domain));
}

// The page a paged gallery adapter last reached, or null.
export async function galleryCursor(name) {
  return (await value("SELECT page FROM gallery_cursors WHERE name = @name", { name })) ?? null;
}

export function setGalleryCursor(name, page) {
  return run(`
    INSERT INTO gallery_cursors (name, page, updated_at) VALUES (@name, @page, @at)
    ON CONFLICT (name) DO UPDATE SET page = excluded.page, updated_at = excluded.updated_at
  `, { name, page, at: now() });
}

export function setSiteStatus(id, status) {
  return get("UPDATE sites SET status = @status, updated_at = @now WHERE id = @id RETURNING *", { status, now: now(), id });
}

// Keyset pagination by id: pass the returned `next` as `cursor` for the next page.
export async function listSites({ status, limit = 50, cursor } = {}) {
  const where = [];
  const params = { limit };
  if (status) { where.push("status = @status"); params.status = status; }
  if (cursor) { where.push("id > @cursor"); params.cursor = cursor; }
  const items = await all(`SELECT * FROM sites ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id LIMIT @limit`, params);
  return { items, next: items.length === limit ? items[items.length - 1].id : null };
}

/* ---------- Pages, screens, sections ---------- */

// One row per (site, path): capturing the same path again updates it.
export function insertPage({ siteId, url = null, path: pagePath, pattern = null, title = null, capturedAt = now() }) {
  return get(`
    INSERT INTO pages (id, site_id, url, path, pattern, title, captured_at)
    VALUES (@id, @siteId, @url, @path, @pattern, @title, @capturedAt)
    ON CONFLICT (site_id, path) DO UPDATE SET
      url = excluded.url, pattern = excluded.pattern, title = excluded.title, captured_at = excluded.captured_at
    RETURNING *
  `, { id: randomUUID(), siteId, url, path: pagePath, pattern, title, capturedAt });
}

export function insertScreen({
  siteId, pageId = null, platform, width = null, height = null,
  fullPath = null, lgPath = null, smPath = null, dominant = null, palette = null, hueBucket = null, theme = null, tokens = null, capturedAt = now(),
}) {
  return get(`
    INSERT INTO screens (id, site_id, page_id, platform, width, height, full_path, lg_path, sm_path, dominant, palette, hue_bucket, theme, tokens, captured_at)
    VALUES (@id, @siteId, @pageId, @platform, @width, @height, @fullPath, @lgPath, @smPath, @dominant, @palette, @hueBucket, @theme, @tokens::jsonb, @capturedAt)
    RETURNING *
  `, { id: randomUUID(), siteId, pageId, platform, width, height, fullPath, lgPath, smPath, dominant, palette: json(palette), hueBucket, theme, tokens: json(tokens), capturedAt });
}

// A screen's design tokens (pipeline/tokens.js), for the backfill.
export async function setScreenTokens(id, tokens) {
  await query("UPDATE screens SET tokens = @tokens::jsonb WHERE id = @id", { id, tokens: json(tokens) });
}

// Screens without design tokens, with their page and site, for the backfill:
// sites that are not opted out, oldest capture first.
export function screensWithoutTokens({ domain = null, limit = 100 } = {}) {
  return all(`
    SELECT sc.id, sc.platform, sc.site_id, s.domain, s.url AS site_url, p.path, p.url AS page_url
    FROM screens sc JOIN sites s ON s.id = sc.site_id LEFT JOIN pages p ON p.id = sc.page_id
    WHERE sc.tokens IS NULL AND sc.page_id IS NOT NULL
      AND (@domain::text IS NULL OR s.domain = @domain)
      AND s.status <> 'optout'
      AND NOT EXISTS (SELECT 1 FROM optouts o WHERE o.domain = s.domain AND ${OPTOUT_BLOCKS})
    ORDER BY sc.captured_at, sc.id
    LIMIT @limit
  `, { domain, limit });
}

export function insertSection({ id = randomUUID(), screenId, siteId, type = null, y = null, height = null, outline = null, imgPath = null, smPath = null }) {
  return get(`
    INSERT INTO sections (id, screen_id, site_id, type, y, height, outline, img_path, sm_path)
    VALUES (@id, @screenId, @siteId, @type, @y, @height, @outline::jsonb, @imgPath, @smPath)
    RETURNING *
  `, { id, screenId, siteId, type, y, height, outline: json(outline), imgPath, smPath });
}

// A section's layout outline (outlineSections in pipeline/sections.js), for the backfill.
export async function setSectionOutline(id, outline) {
  await query("UPDATE sections SET outline = @outline::jsonb WHERE id = @id", { id, outline: json(outline) });
}

// Screens with sections that have no layout outline, for the backfill: each
// with its page and site and those sections ({ id, y, height }, css px, top
// first). Sites that are not opted out, oldest capture first.
export function screensWithoutOutline({ domain = null, limit = 100 } = {}) {
  return all(`
    SELECT sc.id, sc.platform, sc.site_id, s.domain, s.url AS site_url, p.path, p.url AS page_url,
      json_agg(json_build_object('id', x.id, 'y', x.y, 'height', x.height) ORDER BY x.y NULLS LAST, x.id) AS sections
    FROM sections x JOIN screens sc ON sc.id = x.screen_id JOIN sites s ON s.id = sc.site_id LEFT JOIN pages p ON p.id = sc.page_id
    WHERE x.outline IS NULL AND x.y IS NOT NULL AND x.height IS NOT NULL AND sc.page_id IS NOT NULL
      AND (@domain::text IS NULL OR s.domain = @domain)
      AND s.status <> 'optout'
      AND NOT EXISTS (SELECT 1 FROM optouts o WHERE o.domain = s.domain AND ${OPTOUT_BLOCKS})
    GROUP BY sc.id, s.domain, s.url, p.path, p.url
    ORDER BY min(sc.captured_at), sc.id
    LIMIT @limit
  `, { domain, limit });
}

export function listPages(siteId) {
  return all("SELECT * FROM pages WHERE site_id = @siteId ORDER BY path", { siteId });
}

// Deletes a page with its screens and sections. Returns the image paths to remove.
export function deletePage(pageId) {
  return tx(async () => {
    const paths = await deleteScreensForPage(pageId);
    await run("DELETE FROM pages WHERE id = @pageId", { pageId });
    return paths;
  });
}

// Deletes a page's screens (and, by cascade, their sections) before a re-capture.
// Returns the image paths those rows pointed at so the caller can remove the files.
export function deleteScreensForPage(pageId) {
  return tx(async () => {
    const screens = await all("SELECT full_path, lg_path, sm_path FROM screens WHERE page_id = @pageId", { pageId });
    const sections = await all(`
      SELECT x.img_path, x.sm_path FROM sections x JOIN screens sc ON sc.id = x.screen_id WHERE sc.page_id = @pageId`, { pageId });
    const agent = await all(`
      SELECT a.path FROM agent_images a JOIN screens sc ON sc.id = a.screen_id WHERE sc.page_id = @pageId
      UNION ALL
      SELECT a.path FROM agent_images a JOIN sections x ON x.id = a.section_id JOIN screens sc ON sc.id = x.screen_id
      WHERE sc.page_id = @pageId`, { pageId });
    const paths = [
      ...screens.flatMap((s) => [s.full_path, s.lg_path, s.sm_path]),
      ...sections.flatMap((x) => [x.img_path, x.sm_path]),
      ...agent.map((a) => a.path),
    ];
    await run("DELETE FROM screens WHERE page_id = @pageId", { pageId });
    return paths.filter(Boolean);
  });
}

// Replaces the agent images (db/migrations/007) of one screen or one section:
// `tiles` is [{ path, width, height }], top first, and `status` one of
// AGENT_IMAGE_STATUS. Returns the paths it dropped that are not among the new
// ones, for the caller to remove.
export function setAgentImages({ siteId, screenId = null, sectionId = null, status, tiles = [] }) {
  if (!screenId === !sectionId) throw new Error("setAgentImages takes a screenId or a sectionId");
  if (!AGENT_IMAGE_STATUS.some((st) => st.id === status)) throw new Error(`unknown agent image status ${status}`);
  const owner = screenId ? "screen_id" : "section_id";
  const id = screenId ?? sectionId;
  return tx(async () => {
    const old = await all(`DELETE FROM agent_images WHERE ${owner} = @id RETURNING path`, { id });
    for (const [tile, t] of tiles.entries()) {
      await run(`
        INSERT INTO agent_images (path, site_id, screen_id, section_id, tile, width, height)
        VALUES (@path, @siteId, @screenId, @sectionId, @tile, @width, @height)`,
      { path: t.path, siteId, screenId, sectionId, tile, width: t.width, height: t.height });
    }
    await run(`UPDATE ${screenId ? "screens" : "sections"} SET agent_status = @status WHERE id = @id`, { id, status });
    const fresh = new Set(tiles.map((t) => t.path));
    return old.map((r) => r.path).filter((p) => !fresh.has(p));
  });
}

// Screens joined with their page pattern and site fields. Every filter is optional.
export function listScreens({ siteId, platform, pattern, industry, status, limit = 48, offset = 0 } = {}) {
  const where = [];
  const params = { limit, offset };
  const add = (sql, key, v) => { if (v) { where.push(sql); params[key] = v; } };
  add("sc.site_id = @siteId", "siteId", siteId);
  add("sc.platform = @platform", "platform", platform);
  add("p.pattern = @pattern", "pattern", pattern);
  add("s.industry = @industry", "industry", industry);
  add("s.status = @status", "status", status);
  return all(`
    SELECT sc.*, p.pattern, p.path, p.title AS page_title,
           s.domain, s.name AS site_name, s.industry, s.status AS site_status
    FROM screens sc
    JOIN sites s ON s.id = sc.site_id
    LEFT JOIN pages p ON p.id = sc.page_id
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY sc.captured_at DESC, sc.id
    LIMIT @limit OFFSET @offset
  `, params);
}

/* ---------- Events and opt-outs ---------- */

export async function recordEvent(siteId, kind, detail = null) {
  await run("INSERT INTO events (site_id, kind, detail, at) VALUES (@siteId, @kind, @detail, @at)", { siteId: siteId ?? null, kind, detail: json(detail), at: now() });
}

/* ---------- AI spend ---------- */

const utcDay = () => new Date().toISOString().slice(0, 10);

// USD the cron has spent on Claude today (UTC), per ai_spend (migration 019).
export async function aiSpendToday() {
  const row = await get("SELECT usd FROM ai_spend WHERE day = @day", { day: utcDay() });
  return Number(row?.usd ?? 0);
}

// Adds `usd` to today's AI spend.
export async function addAiSpend(usd) {
  if (!(usd > 0)) return;
  await run(`INSERT INTO ai_spend (day, usd) VALUES (@day, @usd)
    ON CONFLICT (day) DO UPDATE SET usd = ai_spend.usd + excluded.usd`, { day: utcDay(), usd });
}

/* ---------- Clicks ---------- */

// Stores a batch of `{ target, label, view, siteId }` clicks in one statement.
// A siteId that names no site is stored as null.
export async function recordClicks(clicks) {
  if (!clicks.length) return 0;
  return run(`
    INSERT INTO clicks (target, label, view, site_id, at)
    SELECT c.target, c.label, c.view, s.id, c.at
    FROM unnest(@targets::text[], @labels::text[], @views::text[], @siteIds::text[], @ats::text[])
      WITH ORDINALITY AS c(target, label, view, site_id, at, n)
    LEFT JOIN sites s ON s.id = c.site_id
    ORDER BY c.n
  `, {
    targets: clicks.map((c) => c.target), labels: clicks.map((c) => c.label ?? null),
    views: clicks.map((c) => c.view ?? null), siteIds: clicks.map((c) => c.siteId ?? null),
    ats: clicks.map(() => now()),
  });
}

// The most-clicked targets since `since` (an ISO time, or null for all time),
// each with its click count, the label it last showed and when it was last clicked.
export function topClicks({ since = null, limit = 100 } = {}) {
  return all(`
    SELECT target, count(*) AS clicks, (array_agg(label ORDER BY id DESC))[1] AS label,
           (array_agg(site_id ORDER BY id DESC))[1] AS site_id, max(at) AS last_at
    FROM clicks WHERE @since::text IS NULL OR at >= @since
    GROUP BY target ORDER BY count(*) DESC, max(at) DESC LIMIT @limit
  `, { since, limit });
}

export async function clickTotals({ since = null } = {}) {
  return get("SELECT count(*) AS clicks, count(DISTINCT target) AS targets FROM clicks WHERE @since::text IS NULL OR at >= @since", { since });
}

// Opt-out lifecycle: a removal request starts 'pending', and the admin marks it
// 'approved' (the site's files and rows are deleted) or 'dismissed'. Pending and
// approved rows hide the domain and block capture; a dismissed one does neither.
export const OPTOUT_STATUSES = Object.freeze(["pending", "approved", "dismissed"]);
// SQL condition on an optouts row (alias `o`) that blocks its domain.
export const OPTOUT_BLOCKS = "coalesce(o.status, 'pending') <> 'dismissed'";

export async function isOptedOut(domain) {
  return !!(await get(`SELECT 1 FROM optouts o WHERE o.domain = @domain AND ${OPTOUT_BLOCKS}`, { domain: normalizeDomain(domain) }));
}

export function getOptout(domain) {
  return get("SELECT * FROM optouts WHERE domain = @domain", { domain: normalizeDomain(domain) });
}

// Records a request. A new request for a dismissed domain reopens it as pending.
export async function addOptout({ domain, email = null, reason = null }) {
  const d = normalizeDomain(domain);
  await run(`
    INSERT INTO optouts (domain, email, reason, created_at, status) VALUES (@d, @email, @reason, @now, 'pending')
    ON CONFLICT (domain) DO UPDATE SET status = 'pending', email = excluded.email, reason = excluded.reason, created_at = excluded.created_at
    WHERE optouts.status = 'dismissed'
  `, { d, email, reason, now: now() });
  return getOptout(d);
}

export function setOptoutStatus(domain, status) {
  return get("UPDATE optouts SET status = @status WHERE domain = @domain RETURNING *", { status, domain: normalizeDomain(domain) });
}

export function listOptouts() {
  return all(`
    SELECT o.*, s.id AS site_id, s.status AS site_status FROM optouts o LEFT JOIN sites s ON s.domain = o.domain
    ORDER BY (o.status = 'pending') DESC NULLS LAST, o.created_at DESC
  `);
}

// Deletes a site's row; pages, screens and sections go with it by cascade.
// The caller removes its shots (lib/shots.js removeSiteShots).
export async function deleteSite(id) {
  return (await run("DELETE FROM sites WHERE id = @id", { id })) > 0;
}

/* ---------- Pending CDN purges ---------- */

// A site whose cached shots still need purging (lib/shots.js purgeSiteShots).
// Recording it again keeps the first date and notes the latest error.
export function addPendingPurge(siteId, error = null) {
  return run(`
    INSERT INTO pending_purge (site_id, created_at, last_error) VALUES (@siteId, @now, @error)
    ON CONFLICT (site_id) DO UPDATE SET last_error = excluded.last_error
  `, { siteId, now: now(), error });
}

export function listPendingPurges(limit = 64) {
  return all("SELECT * FROM pending_purge ORDER BY created_at LIMIT @limit", { limit });
}

export function clearPendingPurges(siteIds) {
  return run("DELETE FROM pending_purge WHERE site_id = ANY(@siteIds::text[])", { siteIds });
}

export function failPendingPurges(siteIds, error) {
  return run("UPDATE pending_purge SET attempts = attempts + 1, last_error = @error WHERE site_id = ANY(@siteIds::text[])", { siteIds, error });
}

// A site's image embeddings (find_similar) and its text embedding
// (find_designs), when it leaves public view.
export async function deleteSiteEmbeddings(siteId) {
  return (await run("DELETE FROM embeddings WHERE site_id = @siteId", { siteId }))
    + (await run("DELETE FROM site_embeddings WHERE site_id = @siteId", { siteId }));
}

/* ---------- Pipeline queue ---------- */

// The `sites` table is the pipeline's queue. A claim moves one site out of a
// resumable status into a transient one in a single UPDATE, so two pipeline
// processes can never take the same site.
const TAGGED_SINCE_APPROVAL = `EXISTS (SELECT 1 FROM events e WHERE e.site_id = sites.id AND e.kind = 'tagged' AND e.at >= sites.approved_at)`;
const TAG_ERRORS_SINCE_APPROVAL = `(SELECT count(*) FROM events e WHERE e.site_id = sites.id AND e.kind = 'tag_error' AND e.at >= sites.approved_at)`;

// Sites someone asked for by hand (admin seeds, `npm run seed`, the operator
// API) go before gallery and search finds, which can pile up faster than the
// cron captures them.
const SEEDS_FIRST = "(coalesce(source, '') = 'manual') DESC";

// Sites someone holds, or has open work on, through the operator API (lib/operator-leases.js).
const LEASED = "EXISTS (SELECT 1 FROM operator_leases l WHERE l.site_id = sites.id AND l.closed_at IS NULL)";

const CLAIMS = {
  // Discovered sites waiting for their home capture; fresh ones before retries,
  // which would otherwise always be first (they were discovered earliest).
  capture: { from: "discovered", to: "queued", order: `coalesce(attempts, 0), ${SEEDS_FIRST}, discovered_at, id` },
  // Captured sites waiting for the judge (left over from a budget cap or a run without a key).
  judge: { from: "captured", to: "judging", order: `${SEEDS_FIRST}, captured_at, id` },
  // Approved sites whose subpages and tags never finished; given up after 3 tagging errors.
  finish: {
    from: "approved", to: "capturing", order: "approved_at, id",
    where: `NOT ${LEASED} AND NOT ${TAGGED_SINCE_APPROVAL} AND ${TAG_ERRORS_SINCE_APPROVAL} < 3 AND coalesce(last_error, '') <> 'crashed'`,
  },
};

// What the operator API hands out, never an opted-out site. A site it approves
// goes through these in turn: "judge", then "home" (styled and its home page
// tagged, logged as 'home_tagged'), then live and still approved "finish" (its
// subpages captured, 'subpages_captured') and "pages" (those tagged, 'tagged').
// Until 'tagged' the direct pipeline's own "finish" may take it instead.
const NOT_OPTED_OUT = `NOT EXISTS (SELECT 1 FROM optouts o WHERE o.domain = sites.domain AND ${OPTOUT_BLOCKS})`;
const sinceApproval = (kind) => `EXISTS (SELECT 1 FROM events e WHERE e.site_id = sites.id AND e.kind = '${kind}' AND e.at >= sites.approved_at)`;
const UNFINISHED = `${CLAIMS.finish.where} AND ${NOT_OPTED_OUT}`;
const OPERATOR_CLAIMS = {
  capture: { ...CLAIMS.capture, where: `${NOT_OPTED_OUT} AND NOT ${LEASED}` },
  judge: { ...CLAIMS.judge, where: `${NOT_OPTED_OUT} AND NOT ${LEASED}` },
  home: { ...CLAIMS.finish, where: `${UNFINISHED} AND NOT ${sinceApproval("home_tagged")}` },
  finish: { ...CLAIMS.finish, to: "approved", where: `${UNFINISHED} AND NOT ${sinceApproval("subpages_captured")}` },
  pages: { ...CLAIMS.finish, to: "approved", where: `${UNFINISHED} AND ${sinceApproval("home_tagged")} AND ${sinceApproval("subpages_captured")}` },
};

// Claims the oldest site waiting for `kind` ("capture", "judge" or "finish"),
// skipping the ids in `exclude`. Returns the claimed row, or undefined.
// FOR UPDATE SKIP LOCKED keeps two concurrent claimers off the same row.
// `domains`, when given, limits the claim to those sites.
export const claimSite = (kind, options) => claim(CLAIMS[kind], options);

// The same for the operator API: `kind` is a key of OPERATOR_CLAIMS. Call it in
// the transaction that opens the lease.
export const claimOperatorSite = (kind, options) => claim(OPERATOR_CLAIMS[kind], options);

function claim(c, { exclude = [], domains = null } = {}) {
  return get(`
    UPDATE sites SET status = @to, updated_at = @now
    WHERE status = @from AND id = (
      SELECT id FROM sites
      WHERE status = @from AND NOT (id = ANY(@exclude::text[])) ${c.where ? "AND " + c.where : ""}
        AND (@domains::text[] IS NULL OR domain = ANY(@domains::text[]))
      ORDER BY ${c.order} LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING *
  `, { from: c.from, to: c.to, now: now(), exclude, domains });
}

// How many sites are waiting for each claim kind.
export const queueCounts = () => countClaims(CLAIMS);

// How many sites the operator API could hand out, per key of OPERATOR_CLAIMS.
export const operatorQueueCounts = () => countClaims(OPERATOR_CLAIMS);

async function countClaims(claims) {
  const entries = await Promise.all(Object.entries(claims).map(async ([kind, c]) => [
    kind,
    await value(`SELECT count(*) FROM sites WHERE status = @from ${c.where ? "AND " + c.where : ""}`, { from: c.from }),
  ]));
  return Object.fromEntries(entries);
}

// Moves a claimed site from one status to another only if it is still in `from`.
export function moveSite(id, from, to) {
  return get("UPDATE sites SET status = @to, updated_at = @now WHERE id = @id AND status = @from RETURNING *", { to, now: now(), id, from });
}

// Shows that a claimed site's run is still alive, so resetStaleClaims leaves it
// alone while an agent takes its time over it.
export function touchClaim(id) {
  return run("UPDATE sites SET updated_at = @now WHERE id = @id AND status IN ('queued', 'capturing', 'judging')", { now: now(), id });
}

// Sites left in a transient status by a crashed run, untouched since `before`,
// go back to where they can be claimed again: queued → discovered, judging →
// captured, capturing → approved when it was finishing an approved site (its
// approval is newer than its home capture), else discovered. Returns the rows reset.
//
// A crash while capturing counts as a capture attempt: a page that kills the
// process (out of memory on a function) would otherwise be claimed first and
// kill every run. After `maxAttempts` it is marked last_error 'crashed': a
// discovered site goes to failed, an approved one stops being finished.
//
// A site held through the operator API is left to its lease: an expired one is
// released first (releaseExpiredLeases).
export async function resetStaleClaims(before, maxAttempts = 3) {
  await releaseExpiredLeases();
  return all(`
    UPDATE sites SET updated_at = @now,
      attempts = CASE WHEN status IN ('queued', 'capturing') THEN coalesce(attempts, 0) + 1 ELSE attempts END,
      last_error = CASE WHEN status IN ('queued', 'capturing') AND coalesce(attempts, 0) + 1 >= @maxAttempts THEN 'crashed' ELSE last_error END,
      status = CASE
        WHEN status = 'judging' THEN 'captured'
        WHEN status = 'capturing' AND approved_at IS NOT NULL AND approved_at = judged_at AND judged_at >= captured_at THEN 'approved'
        WHEN coalesce(attempts, 0) + 1 >= @maxAttempts THEN 'failed'
        ELSE 'discovered' END
    WHERE status IN ('queued', 'capturing', 'judging') AND (updated_at IS NULL OR updated_at < @before) AND NOT ${LEASED}
    RETURNING id, domain, status, last_error, approved_at
  `, { now: now(), before, maxAttempts });
}

// Closes the operator API's leases nobody answered in time and puts their
// sites back where they can be claimed. Scoring work (`held`): judging →
// captured, capturing → approved, never an attempt. A capture whose run died
// counts as one, as in resetStaleClaims: a home capture ('capture', the site is
// queued) → discovered, or failed as 'crashed' after `maxAttempts`; a subpage
// capture ('finish') leaves the site approved and, counting only such crashes
// since its approval, stops being offered then. One
// statement, so a site is never held without a lease or freed while it has one.
// Returns [{ site_id, kind }].
export function releaseExpiredLeases(maxAttempts = 3) {
  return all(`
    WITH expired AS (
      UPDATE operator_leases SET closed_at = @now, outcome = 'expired'
      WHERE closed_at IS NULL AND expires_at <= @now
      RETURNING site_id, kind, held
    ), freed AS (
      UPDATE sites SET updated_at = @now, status = CASE e.held WHEN 'judging' THEN 'captured' ELSE 'approved' END
      FROM expired e WHERE sites.id = e.site_id AND sites.status = e.held
    ), crashed AS (
      UPDATE sites SET updated_at = @now, attempts = coalesce(attempts, 0) + 1,
        last_error = CASE WHEN coalesce(attempts, 0) + 1 >= @maxAttempts THEN 'crashed' ELSE last_error END,
        status = CASE WHEN coalesce(attempts, 0) + 1 >= @maxAttempts THEN 'failed' ELSE 'discovered' END
      FROM expired e WHERE sites.id = e.site_id AND e.kind = 'capture' AND status = 'queued'
      RETURNING sites.id, status, approved_at
    ), unfinished AS (
      UPDATE sites SET updated_at = @now, last_error = 'crashed'
      FROM expired e WHERE sites.id = e.site_id AND e.kind = 'finish' AND status = 'approved'
        AND 1 + (SELECT count(*) FROM events v WHERE v.site_id = sites.id AND v.kind = 'operator_released' AND v.at >= sites.approved_at
          AND v.detail::jsonb @> '{"step": "finish", "reason": "expired"}') >= @maxAttempts
    ), purges AS (
      INSERT INTO pending_purge (site_id, created_at, last_error)
      SELECT id, @now, 'its capture kept crashing' FROM crashed WHERE status = 'failed' AND approved_at IS NOT NULL
      ON CONFLICT (site_id) DO NOTHING
    ), logged AS (
      INSERT INTO events (site_id, kind, detail, at)
      SELECT site_id, 'operator_released', json_build_object('step', kind, 'reason', 'expired')::text, @now FROM expired
    )
    SELECT site_id, kind FROM expired`, { now: now(), maxAttempts });
}

// Failed sites with fewer than `maxAttempts` capture attempts and no permanent
// error go back to discovered. Returns the rows re-queued.
export function requeueFailed(maxAttempts = 3) {
  return all(`
    UPDATE sites SET status = 'discovered', updated_at = @now
    WHERE status = 'failed' AND coalesce(attempts, 0) < @maxAttempts
      AND coalesce(last_error, '') NOT IN ('redirected_offsite', 'blocked', 'robots_disallowed', 'crashed')
      AND NOT EXISTS (SELECT 1 FROM optouts o WHERE o.domain = sites.domain AND ${OPTOUT_BLOCKS})
    RETURNING id, domain
  `, { now: now(), maxAttempts });
}

// Failed sites among `domains` go back to discovered with a fresh attempt count,
// whatever stopped them before (an operator retrying them from another machine,
// README "Capture sites that block datacenter browsers"). Opted-out domains stay
// put; robots.txt is checked again at capture. Returns the rows re-queued.
export function requeueDomains(domains) {
  return all(`
    UPDATE sites SET status = 'discovered', attempts = 0, last_error = NULL, updated_at = @now
    WHERE status = 'failed' AND domain = ANY(@domains::text[])
      AND NOT EXISTS (SELECT 1 FROM optouts o WHERE o.domain = sites.domain AND ${OPTOUT_BLOCKS})
    RETURNING id, domain
  `, { now: now(), domains });
}

// Up to `limit` approved sites captured before `before` go back to discovered
// for a fresh capture and judgement. Returns the rows re-queued.
export function requeueOldCaptures(before, limit) {
  return all(`
    UPDATE sites SET status = 'discovered', attempts = 0, updated_at = @now
    WHERE id IN (
      SELECT id FROM sites WHERE status = 'approved' AND captured_at < @before ORDER BY captured_at LIMIT @limit
    )
    RETURNING id, domain
  `, { now: now(), before, limit });
}

export async function statusCounts() {
  return Object.fromEntries((await all("SELECT status, count(*) AS n FROM sites GROUP BY status")).map((r) => [r.status, r.n]));
}

// The newest error events, joined with the site's domain.
export function recentErrors(limit = 10) {
  return all(`
    SELECT e.at, e.kind, e.detail, s.domain, s.status FROM events e LEFT JOIN sites s ON s.id = e.site_id
    WHERE e.kind IN ('capture_failed', 'judge_failed', 'judge_error', 'tag_error', 'pipeline_error')
    ORDER BY e.id DESC LIMIT @limit
  `, { limit });
}

// Legacy: sites.yc_batch and yc_url, which the code before site_accelerators
// reads. The YC sync keeps writing them so a rollback still has fresh batches;
// nothing reads them now. Drop with the columns.
// Sets the YC batch and page of the sites whose domain is in `rows`
// ([{ domain, batch, url }], domains normalized and unique) and clears them on
// every other site, in one transaction. Rows that already hold the same values
// are left alone. Returns { matched, updated, cleared }.
export function setYcMatches(rows) {
  const domains = rows.map((r) => r.domain);
  const batches = rows.map((r) => r.batch ?? null);
  const urls = rows.map((r) => r.url ?? null);
  return tx(async () => {
    const updated = await run(`
      UPDATE sites s SET yc_batch = m.batch, yc_url = m.url
      FROM unnest(@domains::text[], @batches::text[], @urls::text[]) AS m(domain, batch, url)
      WHERE s.domain = m.domain AND (s.yc_batch IS DISTINCT FROM m.batch OR s.yc_url IS DISTINCT FROM m.url)`,
    { domains, batches, urls });
    const cleared = await run(`
      UPDATE sites SET yc_batch = NULL, yc_url = NULL
      WHERE (yc_batch IS NOT NULL OR yc_url IS NOT NULL) AND NOT (domain = ANY(@domains::text[]))`, { domains });
    const matched = Number(await value("SELECT COUNT(*) FROM sites WHERE domain = ANY(@domains::text[])", { domains }));
    return { matched, updated, cleared };
  });
}

// Stores `program`'s matches (site_accelerators) for the sites whose domain is
// in `rows` ([{ domain, batch, url }], domains normalized and unique), in one
// transaction. With `clear`, the program's rows on every other site are
// deleted; without it (a roster not fully read yet) nothing is removed. Rows
// that already hold the same values are left alone.
// Returns { matched, updated, cleared }.
export function setAcceleratorMatches(program, rows, { clear = true } = {}) {
  const domains = rows.map((r) => r.domain);
  const batches = rows.map((r) => r.batch ?? null);
  const urls = rows.map((r) => r.url ?? null);
  return tx(async () => {
    const updated = await run(`
      INSERT INTO site_accelerators (site_id, program, batch, url)
      SELECT s.id, @program, m.batch, m.url
      FROM unnest(@domains::text[], @batches::text[], @urls::text[]) AS m(domain, batch, url) JOIN sites s ON s.domain = m.domain
      ON CONFLICT (site_id, program) DO UPDATE SET batch = EXCLUDED.batch, url = EXCLUDED.url
      WHERE site_accelerators.batch IS DISTINCT FROM EXCLUDED.batch OR site_accelerators.url IS DISTINCT FROM EXCLUDED.url`,
    { program, domains, batches, urls });
    const cleared = clear
      ? await run(`
        DELETE FROM site_accelerators a USING sites s
        WHERE a.site_id = s.id AND a.program = @program AND NOT (s.domain = ANY(@domains::text[]))`, { program, domains })
      : 0;
    const matched = Number(await value("SELECT COUNT(*) FROM sites WHERE domain = ANY(@domains::text[])", { domains }));
    return { matched, updated, cleared };
  });
}

// The cached websites of `program`'s company pages: Map of company_url →
// { website, checkedAt }.
export async function acceleratorCompanies(program) {
  const rows = await all("SELECT company_url, website, checked_at FROM accelerator_companies WHERE program = @program", { program });
  return new Map(rows.map((r) => [r.company_url, { website: r.website, checkedAt: r.checked_at }]));
}

// Caches what the company pages said: rows are [{ companyUrl, website }].
export function saveAcceleratorCompanies(program, rows) {
  if (!rows.length) return 0;
  return run(`
    INSERT INTO accelerator_companies (program, company_url, website, checked_at)
    SELECT @program, m.url, m.website, @at FROM unnest(@urls::text[], @websites::text[]) AS m(url, website)
    ON CONFLICT (program, company_url) DO UPDATE SET website = EXCLUDED.website, checked_at = EXCLUDED.checked_at`,
  { program, urls: rows.map((r) => r.companyUrl), websites: rows.map((r) => r.website ?? null), at: now() });
}

export function lastEvent(kind) {
  return get("SELECT * FROM events WHERE kind = @kind ORDER BY id DESC LIMIT 1", { kind });
}

// "<status|-> <message>", without the status twice (the SDK's message starts with it).
function lastErrorText(detail) {
  const status = String(detail?.status ?? "-");
  const message = String(detail?.message ?? "");
  return (message.startsWith(`${status} `) ? message : `${status} ${message}`).trim();
}

// The judge is stalled when sites wait in 'captured' and none was judged for this long.
export const JUDGE_STALL_MS = 6 * 60 * 60 * 1000;

// How the judge is doing, for the cron response and the admin warning:
// { lastJudgedAt, waiting, lastError, lastErrorAt, stalled }. Read only.
export async function judgeHealth({ now: at = Date.now() } = {}) {
  const [lastJudgedAt, waiting, err] = await Promise.all([
    value("SELECT max(judged_at) FROM sites"),
    value("SELECT count(*) FROM sites WHERE status = 'captured'"),
    lastEvent("judge_error"),
  ]);
  let detail = err?.detail ?? null;
  if (typeof detail === "string") {
    try { detail = JSON.parse(detail); } catch { detail = { message: detail }; }
  }
  const n = Number(waiting) || 0;
  const stalled = n > 0 && (!lastJudgedAt || at - Date.parse(lastJudgedAt) > JUDGE_STALL_MS);
  return {
    lastJudgedAt: lastJudgedAt ?? null, waiting: n,
    lastError: err ? lastErrorText(detail) : null, lastErrorAt: err?.at ?? null,
    stalled,
  };
}

/* ---------- Accounts ---------- */

export const getUserByEmail = (email) => get("SELECT * FROM users WHERE email = @email", { email });

// Inserts a user; undefined when the email is already taken (race-safe).
export function createUser({ email, passwordHash = null, name = null }) {
  return get(`
    INSERT INTO users (id, email, password_hash, name, created_at) VALUES (@id, @email, @passwordHash, @name, @at)
    ON CONFLICT (email) DO NOTHING RETURNING *`, { id: randomUUID(), email, passwordHash, name, at: now() });
}

export const getUserByIdentity = (provider, subject) => get(
  "SELECT u.* FROM auth_identities i JOIN users u ON u.id = i.user_id WHERE i.provider = @provider AND i.subject = @subject",
  { provider, subject });

export const linkIdentity = (provider, subject, userId) => run(
  "INSERT INTO auth_identities (provider, subject, user_id, created_at) VALUES (@provider, @subject, @userId, @at) ON CONFLICT DO NOTHING",
  { provider, subject, userId, at: now() });

// Inserts a session; false when it was not. With `passwordHash` (a password
// sign-in) only while the account still has that hash, so a sign-in that
// checked a password a reset has since replaced gets no session.
export async function insertSession({ tokenHash, userId, expiresAt, passwordHash = null }) {
  await run("DELETE FROM sessions WHERE expires_at < @at", { at: now() });
  return (await run(`INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
    SELECT @tokenHash, u.id, @at, @expiresAt FROM users u
    WHERE u.id = @userId AND (@passwordHash::text IS NULL OR u.password_hash = @passwordHash)`,
  { tokenHash, userId, at: now(), expiresAt, passwordHash })) > 0;
}

export const getSessionUser = (tokenHash) => get(
  "SELECT u.id, u.email, u.name, u.email_verified_at, (u.password_hash IS NOT NULL) AS has_password FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = @tokenHash AND s.expires_at > @at",
  { tokenHash, at: now() });

// Whether a user may use the admin on any deployment (lib/admin.js): the email
// is allowlisted (`emails`, from SQRAP_ADMIN_EMAILS, or a row in admin_emails),
// Google has vouched for it through a linked identity, and the account has no
// password, because a password signup never proves its owner holds the address.
export const isAdminUser = async (userId, emails = []) => Boolean(await get(`
  SELECT 1 FROM users u
  WHERE u.id = @userId AND u.password_hash IS NULL
    AND (u.email = ANY(@emails::text[]) OR EXISTS (SELECT 1 FROM admin_emails a WHERE a.email = u.email))
    AND EXISTS (SELECT 1 FROM auth_identities i WHERE i.user_id = u.id AND i.provider = 'google')`, { userId, emails }));

export const deleteSession = (tokenHash) => run("DELETE FROM sessions WHERE token_hash = @tokenHash", { tokenHash });

/* ---------- Emailed links (password reset, email verification) ---------- */

// Stores the SHA-256 of an emailed token (never the token) and drops expired ones.
export async function insertAuthToken({ tokenHash, userId, purpose, expiresAt }) {
  await run("DELETE FROM auth_tokens WHERE expires_at < @at", { at: now() });
  await run(`INSERT INTO auth_tokens (token_hash, user_id, purpose, created_at, expires_at)
    VALUES (@tokenHash, @userId, @purpose, @at, @expiresAt)`, { tokenHash, userId, purpose, at: now(), expiresAt });
}

// Spends a token once: the user id when it was unused, unexpired and for
// `purpose`, else undefined. One UPDATE, so two concurrent uses cannot both win.
export const spendAuthToken = async (tokenHash, purpose) => (await get(`
  UPDATE auth_tokens SET used_at = @at
  WHERE token_hash = @tokenHash AND purpose = @purpose AND used_at IS NULL AND expires_at > @at
  RETURNING user_id`, { tokenHash, purpose, at: now() }))?.user_id;

// Spends every outstanding token of a user (all purposes, or one).
export const spendAuthTokensOf = (userId, purpose = null) => run(`
  UPDATE auth_tokens SET used_at = @at
  WHERE user_id = @userId AND used_at IS NULL AND (@purpose::text IS NULL OR purpose = @purpose)`, { userId, purpose, at: now() });

export const markEmailVerified = (userId) => run(
  "UPDATE users SET email_verified_at = @at WHERE id = @userId AND email_verified_at IS NULL", { userId, at: now() });

// Sets a new password on an account that still has one (a Google sign-in may
// have dropped it since the link was sent). True when it was set.
export const replacePassword = async (userId, passwordHash) => (await run(
  "UPDATE users SET password_hash = @passwordHash WHERE id = @userId AND password_hash IS NOT NULL", { userId, passwordHash })) > 0;

export const deleteSessionsOf = (userId) => run("DELETE FROM sessions WHERE user_id = @userId", { userId });

export const getUserById = (id) => get("SELECT * FROM users WHERE id = @id", { id });

/* ---------- Saved designs (likes) ---------- */

export const LIKES_MAX = 500;

// The user's saved targets ("site:<id>", "page:<id>:<platform>"), newest first.
export async function listLikeTargets(userId) {
  return (await all("SELECT target FROM likes WHERE user_id = @userId ORDER BY created_at DESC, target", { userId })).map((r) => r.target);
}

// Saves a target unless the user already has LIKES_MAX; true when it is saved
// (already or now), false at the limit. The user row lock serializes concurrent saves.
export function insertLike({ userId, target, siteId, pageId = null, platform = null }) {
  return tx(async () => {
    await get("SELECT id FROM users WHERE id = @userId FOR UPDATE", { userId });
    if (await get("SELECT 1 FROM likes WHERE user_id = @userId AND target = @target", { userId, target })) return true;
    if ((await value("SELECT count(*) FROM likes WHERE user_id = @userId", { userId })) >= LIKES_MAX) return false;
    await run(`
      INSERT INTO likes (user_id, target, site_id, page_id, platform, created_at) VALUES (@userId, @target, @siteId, @pageId, @platform, @at)
      ON CONFLICT DO NOTHING`, { userId, target, siteId, pageId, platform, at: now() });
    return true;
  });
}

export const deleteLike = (userId, target) => run("DELETE FROM likes WHERE user_id = @userId AND target = @target", { userId, target });

/* ---------- Boards (named collections of saved designs) ---------- */

// Limits against abuse, not to upsell.
export const BOARDS_MAX = 200;
export const BOARD_ITEMS_MAX = 1000;
export const BOARD_NAME_MAX = 60;

// The board `id` when it belongs to `userId`, else undefined.
export const getOwnBoard = (userId, id) => get("SELECT * FROM boards WHERE id = @id AND user_id = @userId", { id, userId });

// A public board by its share id.
export const getPublicBoard = (shareId) => get("SELECT * FROM boards WHERE share_id = @shareId AND is_public", { shareId });

// Creates a board unless the user already has BOARDS_MAX; returns the row, or
// null at the limit. The user row lock serializes concurrent creates.
export function insertBoard({ userId, name }) {
  return tx(async () => {
    await get("SELECT id FROM users WHERE id = @userId FOR UPDATE", { userId });
    if ((await value("SELECT count(*) FROM boards WHERE user_id = @userId", { userId })) >= BOARDS_MAX) return null;
    const at = now();
    return get(`
      INSERT INTO boards (id, user_id, name, share_id, is_public, created_at, updated_at)
      VALUES (@id, @userId, @name, @shareId, false, @at, @at) RETURNING *`,
    { id: randomUUID(), userId, name, shareId: randomBytes(12).toString("base64url"), at });
  });
}

// Renames a board and/or sets whether it is public; returns the row, or undefined
// when it is not the user's. Going from private to public draws a new share id,
// so links handed out before it was made private stay dead.
export function updateBoard(userId, id, { name, isPublic }) {
  const sets = ["updated_at = @at"];
  if (name !== undefined) sets.push("name = @name");
  if (isPublic !== undefined) sets.push("share_id = CASE WHEN @isPublic AND NOT is_public THEN @shareId ELSE share_id END", "is_public = @isPublic");
  return get(`UPDATE boards SET ${sets.join(", ")} WHERE id = @id AND user_id = @userId RETURNING *`,
    { id, userId, name: name ?? null, isPublic: isPublic ?? null, shareId: randomBytes(12).toString("base64url"), at: now() });
}

// True when the board existed and belonged to `userId`. Its items go with it.
export async function deleteBoard(userId, id) {
  return (await run("DELETE FROM boards WHERE id = @id AND user_id = @userId", { id, userId })) > 0;
}

// Adds a target to a board unless it already has BOARD_ITEMS_MAX; true when it
// is on the board (already or now), false at the limit, null when the board is
// gone (deleted meanwhile). The board row lock serializes concurrent adds.
export function insertBoardItem({ boardId, target, siteId, pageId = null, platform = null }) {
  return tx(async () => {
    if (!(await get("SELECT id FROM boards WHERE id = @boardId FOR UPDATE", { boardId }))) return null;
    if (await get("SELECT 1 FROM board_items WHERE board_id = @boardId AND target = @target", { boardId, target })) return true;
    if ((await value("SELECT count(*) FROM board_items WHERE board_id = @boardId", { boardId })) >= BOARD_ITEMS_MAX) return false;
    const at = now();
    await run(`
      INSERT INTO board_items (board_id, target, site_id, page_id, platform, created_at) VALUES (@boardId, @target, @siteId, @pageId, @platform, @at)
      ON CONFLICT DO NOTHING`, { boardId, target, siteId, pageId, platform, at });
    await run("UPDATE boards SET updated_at = @at WHERE id = @boardId", { boardId, at });
    return true;
  });
}

export async function deleteBoardItem(boardId, target) {
  const n = await run("DELETE FROM board_items WHERE board_id = @boardId AND target = @target", { boardId, target });
  if (n) await run("UPDATE boards SET updated_at = @at WHERE id = @boardId", { boardId, at: now() });
  return n > 0;
}

/* ---------- Agent API keys and usage ---------- */

export const API_KEYS_MAX = 3;

export const listApiKeys = (userId) => all(
  "SELECT id, prefix, name, created_at FROM api_keys WHERE user_id = @userId ORDER BY created_at, id", { userId });

// Inserts a key unless the user already has API_KEYS_MAX; returns the row, or
// null when at the limit. The user row lock serializes concurrent creates.
export function insertApiKey({ userId, keyHash, prefix, name = null }) {
  return tx(async () => {
    await get("SELECT id FROM users WHERE id = @userId FOR UPDATE", { userId });
    const n = await value("SELECT count(*) FROM api_keys WHERE user_id = @userId", { userId });
    if (n >= API_KEYS_MAX) return null;
    return get(`
      INSERT INTO api_keys (id, user_id, key_hash, prefix, name, created_at) VALUES (@id, @userId, @keyHash, @prefix, @name, @at)
      RETURNING id, prefix, name, created_at`, { id: randomUUID(), userId, keyHash, prefix, name, at: now() });
  });
}

// True when the key existed and belonged to `userId`.
export async function deleteApiKey(userId, id) {
  return (await run("DELETE FROM api_keys WHERE id = @id AND user_id = @userId", { id, userId })) > 0;
}

export const getApiKeyByHash = (keyHash) => get(
  "SELECT id, user_id FROM api_keys WHERE key_hash = @keyHash", { keyHash });

// Overwrites the stored numbers of one week: rows are { metric, name, value }.
export function saveAgentUsage(week, rows) {
  return tx(async () => {
    for (const r of rows) {
      await run(`
        INSERT INTO agent_usage_weekly (week, metric, name, value, updated_at) VALUES (@week, @metric, @name, @value, @at)
        ON CONFLICT (week, metric, name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      { week, metric: r.metric, name: r.name ?? "", value: r.value, at: now() });
    }
  });
}
