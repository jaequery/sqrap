// Read-only queries behind the public browse API (app/api/**). Server only, like
// lib/db.js, whose connection it uses.
//
// Only public sites are ever returned: status 'approved' (plus 'captured' when
// SQRAP_SHOW_UNJUDGED=1, for local development) and a domain with no pending or
// approved row in `optouts`. Lists take a 1-based `page` of a fixed size and return
// `page` and `pages` with it; a page past the end returns the last one. Without
// `page` they use keyset pagination: pass the returned `next` back as `cursor`; a
// cursor that does not decode starts again from the first page.
//
// With `{ raw: true }` the lists and querySite return the database rows instead
// of the browser shapes below, for the agent API (lib/agent-api.js) to shape.
import { all, get, OPTOUT_BLOCKS } from "./db.js";
import { EMBED_MODEL, TEXT_EMBED_MODEL } from "./embed-model.js";
import { ACCELERATORS, acceleratorsOut, COLOR_BUCKETS, IMAGERY, INDUSTRIES, PAGE_PATTERNS, PLATFORMS, SECTION_TYPES, STYLES, THEMES } from "./taxonomy.js";
import { countryName, isCountryCode, regionOf, REGIONS } from "./regions.js";
import { ensureIndex, MATCH, RANK, searchQuery } from "./search.js";

// CSS widths the capture engine shoots at (pipeline/browser.js VIEWPORTS). A
// section crop's aspect is this width over its stored css height.
const VIEWPORT_WIDTH = { desktop: 1440, mobile: 390 };

// Image URL under app/shots. Screen files keep their name across re-captures, so
// they carry the capture time to get past the year-long immutable cache.
const shot = (rel, version) => (rel ? `/shots/${rel}${version ? `?v=${encodeURIComponent(version)}` : ""}` : null);

function publicStatuses() {
  return (process.env.SQRAP_SHOW_UNJUDGED ?? process.env.JETHRO_SHOW_UNJUDGED) === "1" ? ["approved", "captured"] : ["approved"];
}

// Condition on the `s` (sites) alias.
export function publicSites(params) {
  const statuses = publicStatuses();
  statuses.forEach((st, i) => { params[`st${i}`] = st; });
  return `s.status IN (${statuses.map((_, i) => `@st${i}`).join(", ")})
    AND NOT EXISTS (SELECT 1 FROM optouts o WHERE o.domain = s.domain AND ${OPTOUT_BLOCKS})`;
}

const oneOf = (list, v) => (v && list.includes(v) ? v : "");

// Drops filter values outside the taxonomy instead of returning an impossible empty list.
export function cleanFilters(input = {}) {
  return {
    q: String(input.q || "").trim().slice(0, 100),
    platform: oneOf(PLATFORMS.map((p) => p.id), input.platform),
    pattern: oneOf(PAGE_PATTERNS, input.pattern),
    section: oneOf(SECTION_TYPES, input.section),
    industry: oneOf(INDUSTRIES, input.industry),
    color: oneOf(COLOR_BUCKETS.map((c) => c.id), input.color),
    theme: oneOf(THEMES.map((t) => t.id), input.theme),
    style: oneOf(STYLES.map((st) => st.id), input.style),
    imagery: oneOf(IMAGERY.map((i) => i.id), input.imagery),
    country: isCountryCode(input.country) ? input.country : "",
    // A program id from ACCELERATORS; `yc=1` (the older YC-only filter) is
    // `accel=yc` when no accel is given. Anything else is unset.
    accel: oneOf(ACCELERATORS.map((a) => a.id), input.accel) || (!input.accel && String(input.yc ?? "") === "1" ? "yc" : ""),
  };
}

// The site's accelerator rows as a JSON array ([{ program, batch, url }],
// [] when none), on the `s` (sites) alias; shape them with acceleratorsOut.
export const ACCELERATORS_COL = `(SELECT COALESCE(json_agg(json_build_object('program', a.program, 'batch', a.batch, 'url', a.url)), '[]'::json)
  FROM site_accelerators a WHERE a.site_id = s.id) AS accelerators`;

const likeArg = (q) => `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;

// Sets @fts in `params` and returns true when `q` uses the full-text index
// rather than ILIKE (see searchQuery).
function useFts(f, params) {
  const fts = f.q && searchQuery(f.q);
  if (!fts) return false;
  params.fts = fts;
  return true;
}

// A `hits` table of the pages matching @fts with their score, higher is better.
const HITS = `WITH hits AS MATERIALIZED (SELECT site_id, page_id, ${RANK} AS score FROM search_idx WHERE ${MATCH}) `;

// Conditions on a screen row `sc`, its page `p` and its site `s`. With
// `ranked`, the caller joins HITS itself and the `q` condition is left out.
function screenWhere(f, params, { ranked = false } = {}) {
  const where = [publicSites(params)];
  if (useFts(f, params)) {
    if (!ranked) where.push(`sc.page_id IN (SELECT page_id FROM search_idx WHERE ${MATCH})`);
  } else if (f.q) {
    params.q = likeArg(f.q);
    where.push(`(s.name ILIKE @q ESCAPE '\\' OR s.domain ILIKE @q ESCAPE '\\' OR s.tagline ILIKE @q ESCAPE '\\'
      OR s.industry ILIKE @q ESCAPE '\\' OR p.title ILIKE @q ESCAPE '\\' OR p.pattern ILIKE @q ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM sections qx WHERE qx.screen_id = sc.id AND qx.type ILIKE @q ESCAPE '\\'))`);
  }
  if (f.platform) { params.platform = f.platform; where.push("sc.platform = @platform"); }
  if (f.pattern) { params.pattern = f.pattern; where.push("p.pattern = @pattern"); }
  if (f.industry) { params.industry = f.industry; where.push("s.industry = @industry"); }
  if (f.section) { params.section = f.section; where.push("EXISTS (SELECT 1 FROM sections fx WHERE fx.screen_id = sc.id AND fx.type = @section)"); }
  if (f.color) { params.color = f.color; where.push("sc.hue_bucket = @color"); }
  if (f.theme) { params.theme = f.theme; where.push("sc.theme = @theme"); }
  if (f.style) { params.style = [f.style]; where.push("s.style @> @style::text[]"); }
  // A page's primary or secondary image treatment.
  if (f.imagery) { params.imagery = f.imagery; where.push("(p.imagery = @imagery OR @imagery = ANY(p.imagery_secondary))"); }
  if (f.country) { params.country = f.country; where.push("s.country = @country"); }
  if (f.accel) { params.accel = f.accel; where.push("EXISTS (SELECT 1 FROM site_accelerators fa WHERE fa.site_id = s.id AND fa.program = @accel)"); }
  return where;
}

/* ---------- Cursors ---------- */

const encodeCursor = (key, id) => Buffer.from(JSON.stringify([key, id])).toString("base64url");

// `keyType` is "number" for a score key, else "string": a cursor from the other
// kind of list (say, from before `q` changed) starts again from the first page.
function decodeCursor(cursor, keyType) {
  if (!cursor) return null;
  try {
    const v = JSON.parse(Buffer.from(String(cursor), "base64url").toString());
    return Array.isArray(v) && v.length === 2 && typeof v[0] === keyType && typeof v[1] === "string" ? v : null;
  } catch {
    return null;
  }
}

function clampLimit(limit, fallback) {
  const n = Number.parseInt(limit, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), 100) : fallback;
}

// A 1-based page number, or null when absent or not a positive integer.
function pageNumber(v) {
  const n = Number(v);
  return v != null && v !== "" && Number.isInteger(n) && n >= 1 ? n : null;
}

// Runs one page of `select`, newest (or best-scoring) first: numbered page `num`
// of `size` rows, or else the keyset page after `cursor`. Rows must carry
// `sort_key` (the value of `keyExpr`) and `id` (the value of `idExpr`); the id
// breaks ties so the order is the same on every page.
async function page({ select, count, where, params, cursor, limit, num, size, keyExpr, idExpr, scored = false }) {
  const total = (await get(`${count} WHERE ${where.join(" AND ")}`, params)).n;
  const order = `ORDER BY ${keyExpr} DESC, ${idExpr} DESC`;
  num = pageNumber(num);
  if (num) {
    const pages = Math.max(1, Math.ceil(total / size));
    num = Math.min(num, pages);
    const items = await all(`${select} WHERE ${where.join(" AND ")} ${order} LIMIT @limit OFFSET @offset`,
      { ...params, limit: size, offset: (num - 1) * size });
    return { items, total, page: num, pages, next: null };
  }
  const c = decodeCursor(cursor, scored ? "number" : "string");
  const w = [...where];
  const p = { ...params, limit: limit + 1 };
  if (c) {
    w.push(`(${keyExpr} < @ck OR (${keyExpr} = @ck AND ${idExpr} < @cid))`);
    p.ck = c[0]; p.cid = c[1];
  }
  const rows = await all(`${select} WHERE ${w.join(" AND ")} ${order} LIMIT @limit`, p);
  const more = rows.length > limit;
  const items = more ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return { items, total, next: more ? encodeCursor(last.sort_key, last.id) : null };
}

/* ---------- Shapes sent to the browser ---------- */

function siteOut(s) {
  return {
    id: s.id, name: s.name || s.domain, domain: s.domain, url: s.url || `https://${s.domain}/`,
    tagline: s.tagline, description: s.description, industry: s.industry, country: s.country, style: s.style ?? [],
    toneA: s.tone_a, toneB: s.tone_b, capturedAt: s.captured_at,
    accelerators: acceleratorsOut(s.accelerators),
  };
}

// The browse shapes carry `similar`: true when the item has an image embedding,
// so "More like this" (/api/similar) can find others like it. Only sections and
// home-page screens are embedded (pipeline/embed.js).
export function screenOut(r) {
  return {
    id: r.id, siteId: r.site_id, pageId: r.page_id, siteName: r.site_name || r.domain, domain: r.domain,
    platform: r.platform, pattern: r.pattern, path: r.path, url: r.page_url, title: r.page_title,
    width: r.width, height: r.height,
    full: shot(r.full_path, r.captured_at), lg: shot(r.lg_path, r.captured_at), sm: shot(r.sm_path, r.captured_at),
    toneA: r.tone_a, toneB: r.tone_b, color: r.hue_bucket, theme: r.theme,
    similar: !!r.embedded,
  };
}

export function sectionOut(r) {
  return {
    id: r.id, siteId: r.site_id, siteName: r.site_name || r.domain, domain: r.domain,
    type: r.type, platform: r.platform, pattern: r.pattern, path: r.path, url: r.page_url,
    width: VIEWPORT_WIDTH[r.platform] || 1440, height: r.height || 1,
    img: shot(r.img_path), sm: shot(r.sm_path),
    similar: !!r.embedded,
  };
}

// `embedded`: whether the section or screen aliased `alias` has a stored image embedding.
const embedded = (alias) => `EXISTS (SELECT 1 FROM embeddings em WHERE em.id = ${alias}.id
  AND em.model = '${EMBED_MODEL}' AND em.embedding IS NOT NULL) AS embedded`;
export const SECTION_EMBEDDED = embedded("x");

export const SCREEN_COLS = `sc.*, p.pattern, p.path, p.url AS page_url, p.title AS page_title,
  p.imagery, p.imagery_secondary, p.hero_image,
  s.domain, s.name AS site_name, s.tone_a, s.tone_b, ${embedded("sc")}`;

/* ---------- Public queries ---------- */

export async function isPublicSite(id) {
  const params = { id };
  return !!(await get(`SELECT 1 FROM sites s WHERE s.id = @id AND ${publicSites(params)}`, params));
}

const SITE_KEY = "COALESCE(s.approved_at, s.captured_at, s.discovered_at, '')";

// A site's screen on `platform` that stands for it (raw row): its first page
// with `pattern`, else its home page, else its first page. Undefined when the
// site has no screen on that platform.
export function coverScreen(siteId, platform, pattern) {
  return get(`
    SELECT ${SCREEN_COLS} FROM screens sc JOIN sites s ON s.id = sc.site_id LEFT JOIN pages p ON p.id = sc.page_id
    WHERE sc.site_id = @siteId AND sc.platform = @platform
    ORDER BY (p.pattern = @pattern) DESC NULLS LAST, (p.path = '/') DESC NULLS LAST, p.path LIMIT 1`,
  { siteId, platform, pattern: pattern || "Home" });
}

// Sites with at least one screen matching every filter, newest approval first,
// or best match first for a full-text `q`. Each carries a desktop and a mobile
// cover: the home page, or the first page with the chosen pattern.
export async function querySites(input = {}, { cursor, limit, page: num } = {}, { raw = false } = {}) {
  const f = cleanFilters(input);
  if (f.q) await ensureIndex();
  const params = {};
  const inner = screenWhere(f, params);
  const where = [publicSites(params), `EXISTS (SELECT 1 FROM screens sc LEFT JOIN pages p ON p.id = sc.page_id WHERE sc.site_id = s.id AND ${inner.join(" AND ")})`];
  const hits = !!params.fts;
  const res = await page({
    select: hits
      ? `${HITS}SELECT s.*, ${ACCELERATORS_COL}, h.score AS sort_key FROM sites s JOIN (SELECT site_id, max(score) AS score FROM hits GROUP BY site_id) h ON h.site_id = s.id`
      : `SELECT s.*, ${ACCELERATORS_COL}, ${SITE_KEY} AS sort_key FROM sites s`,
    count: "SELECT COUNT(*) AS n FROM sites s",
    where, params, cursor, limit: clampLimit(limit, 24), num, size: 24, keyExpr: hits ? "h.score" : SITE_KEY, idExpr: "s.id", scored: hits,
  });
  res.items = await Promise.all(res.items.map((s) => withCover(s, f, raw)));
  return res;
}

// A site row with its desktop and mobile cover for the filters `f`, shaped for
// the browser unless `raw`.
async function withCover(s, f, raw = false) {
  const pick = async (platform) => {
    if (f.platform && f.platform !== platform) return null;
    const r = await coverScreen(s.id, platform, f.pattern);
    return r ? (raw ? r : screenOut(r)) : null;
  };
  const [desktop, mobile] = await Promise.all([pick("desktop"), pick("mobile")]);
  return { ...(raw ? s : siteOut(s)), cover: { desktop, mobile } };
}

// The screen of public site `siteId` (raw row) that best fits the filters in
// `input` (no `q`): one matching them all, desktop and the home page first.
// Undefined when none does.
export function matchingScreen(siteId, input = {}) {
  const params = { siteId };
  const where = screenWhere(cleanFilters({ ...input, q: "" }), params);
  return get(`
    SELECT ${SCREEN_COLS} FROM screens sc JOIN sites s ON s.id = sc.site_id LEFT JOIN pages p ON p.id = sc.page_id
    WHERE sc.site_id = @siteId AND ${where.join(" AND ")}
    ORDER BY (sc.platform = 'desktop') DESC, (p.path = '/') DESC NULLS LAST, p.path, sc.id LIMIT 1`, params);
}

// Up to `limit` public sites (raw rows) with a screen matching every filter in
// `input` (no `q`), for a design brief, leaving out the ids in `exclude`. With
// `vec` (pgvector text) and the embeddings' `model`, each row carries the
// `similarity` of the site's most similar embedded screen (only home-page
// screens are embedded, pipeline/embed.js) and the most similar
// come first; otherwise (and after those) the judge's best, then the newest.
export async function queryBriefSites(input = {}, { vec = null, model = null, exclude = [], limit = 6 } = {}) {
  const f = cleanFilters({ ...input, q: "" });
  const params = { limit, exclude: [...exclude] };
  const inner = screenWhere(f, params);
  let similarity = "NULL::float8";
  if (vec) {
    Object.assign(params, { vec, model });
    similarity = `(SELECT max(1 - (e.embedding <=> @vec::vector)) FROM embeddings e
      WHERE e.site_id = s.id AND e.screen_id IS NOT NULL AND e.embedding IS NOT NULL AND e.model = @model)`;
  }
  return all(`
    SELECT s.*, ${ACCELERATORS_COL}, ${similarity} AS similarity FROM sites s
    WHERE ${publicSites(params)} AND NOT (s.id = ANY(@exclude))
      AND EXISTS (SELECT 1 FROM screens sc LEFT JOIN pages p ON p.id = sc.page_id WHERE sc.site_id = s.id AND ${inner.join(" AND ")})
    ORDER BY similarity DESC NULLS LAST, s.quality DESC NULLS LAST, s.approved_at DESC NULLS LAST, s.id
    LIMIT @limit`, params);
}

/* ---------- Brief matching (find_designs, lib/agent-api.js agentMatch) ---------- */

// The largest cosine similarity of a stored image vector of site `s`'s
// home-page screens to the vector parameter `param`.
const homeSimilarity = (param) => `(SELECT max(1 - (e.embedding <=> ${param}::vector)) FROM embeddings e
  WHERE e.site_id = s.id AND e.screen_id IS NOT NULL AND e.embedding IS NOT NULL AND e.model = @model)`;

// Every public site with a screen matching the filters in `input` (no `q`),
// leaving out the ids in `exclude`, with its match signals against `qvec` (an
// embedded brief) and `img` (an embedded screenshot, optional), pgvector text:
// [{ id, quality, text_sim, visual_sim, look_sim }]. text_sim compares the
// site's text vector (site_embeddings, `textModel`) with the brief, look_sim its
// home-page screens' image vectors (`model`) with the screenshot; each is null
// when there is no vector (or no `qvec`, while no site has a text vector of
// `textModel`). visual_sim (the brief against images) is always null: the image
// vectors (SigLIP) and the text vectors (BGE) are different spaces.
export function matchSiteSignals(input = {}, { qvec = null, img = null, model, textModel, exclude = [] }) {
  const f = cleanFilters({ ...input, q: "" });
  const params = { model, exclude: [...exclude] };
  if (qvec) Object.assign(params, { qvec, textModel });
  if (img) params.img = img;
  const inner = screenWhere(f, params);
  return all(`
    SELECT s.id, s.quality,
      ${qvec ? `(SELECT 1 - (se.embedding <=> @qvec::vector) FROM site_embeddings se
        WHERE se.site_id = s.id AND se.embedding IS NOT NULL AND se.model = @textModel)` : "NULL::float8"} AS text_sim,
      NULL::float8 AS visual_sim,
      ${img ? homeSimilarity("@img") : "NULL::float8"} AS look_sim
    FROM sites s
    WHERE ${publicSites(params)} AND NOT (s.id = ANY(@exclude))
      AND EXISTS (SELECT 1 FROM screens sc LEFT JOIN pages p ON p.id = sc.page_id WHERE sc.site_id = s.id AND ${inner.join(" AND ")})`, params);
}

// "Similar sites" on a site page (/api/similar-sites): up to `limit` other
// public sites ranked by the cosine similarity of their text vector
// (site_embeddings, pipeline/embed-sites.js) to site `id`'s, compared exactly
// (no index), most similar first, each with its covers as in querySites.
// Null when `id` is not a public site; [] when it has no vector yet.
export async function similarSites(id, limit = 12) {
  const params = { id, model: TEXT_EMBED_MODEL };
  const src = await get(`
    SELECT se.embedding IS NOT NULL AS has_vec FROM sites s
    LEFT JOIN site_embeddings se ON se.site_id = s.id AND se.model = @model
    WHERE s.id = @id AND ${publicSites(params)}`, params);
  if (!src) return null;
  if (!src.has_vec) return [];
  const p = { id, model: TEXT_EMBED_MODEL, limit };
  const rows = await all(`
    WITH q AS (SELECT embedding FROM site_embeddings WHERE site_id = @id AND model = @model AND embedding IS NOT NULL)
    SELECT s.*, ${ACCELERATORS_COL}, 1 - (se.embedding <=> q.embedding) AS similarity
    FROM q, site_embeddings se JOIN sites s ON s.id = se.site_id
    WHERE se.model = @model AND se.embedding IS NOT NULL AND s.id <> @id AND ${publicSites(p)}
      AND EXISTS (SELECT 1 FROM screens sc WHERE sc.site_id = s.id)
    ORDER BY se.embedding <=> q.embedding, s.id
    LIMIT @limit`, p);
  return Promise.all(rows.map((s) => withCover(s, cleanFilters())));
}

// Whether any public site has a text vector of `model` (site_embeddings): none
// while the sites are embedded again after a model change.
export async function hasSiteTextVectors(model) {
  const params = { model };
  return !!(await get(`SELECT 1 AS x FROM site_embeddings se JOIN sites s ON s.id = se.site_id
    WHERE se.model = @model AND se.embedding IS NOT NULL AND ${publicSites(params)} LIMIT 1`, params));
}

// Public site rows (with their accelerators) by id, in no particular order.
export function sitesByIds(ids) {
  if (!ids.length) return [];
  const params = { ids };
  return all(`SELECT s.*, ${ACCELERATORS_COL} FROM sites s WHERE s.id = ANY(@ids) AND ${publicSites(params)}`, params);
}

// Public sites by id in the browse card shape (with covers for the filters in
// `input`, as querySites), in the order of `ids`; ids that are not public drop out.
export async function siteCards(ids, input = {}) {
  const rows = new Map((await sitesByIds(ids)).map((s) => [s.id, s]));
  const f = cleanFilters(input);
  return Promise.all(ids.filter((id) => rows.has(id)).map((id) => withCover(rows.get(id), f)));
}

const ownSimilarity = (param) => `CASE WHEN e.embedding IS NULL THEN NULL ELSE 1 - (e.embedding <=> ${param}::vector) END`;
// Rows per query, at most: a few dozen sites rarely have more.
const MATCH_ROWS = 3000;

// The screens (raw rows, as queryScreens) of the public sites `siteIds` that
// match the filters in `input` (no `q`), each with the site's styles and
// industry and the similarity of its own image vector (only home-page screens
// have one) to `img` (look_sim), null without a vector. visual_sim is always
// null (see matchSiteSignals).
export function matchScreens(siteIds, input = {}, { img = null, model }) {
  if (!siteIds.length) return [];
  const params = { siteIds, model, limit: MATCH_ROWS };
  if (img) params.img = img;
  const where = screenWhere(cleanFilters({ ...input, q: "" }), params);
  return all(`
    SELECT ${SCREEN_COLS}, s.style AS site_style, s.industry AS site_industry,
      NULL::float8 AS visual_sim, ${img ? ownSimilarity("@img") : "NULL::float8"} AS look_sim
    FROM screens sc JOIN sites s ON s.id = sc.site_id LEFT JOIN pages p ON p.id = sc.page_id
    LEFT JOIN embeddings e ON e.id = sc.id AND e.model = @model AND e.embedding IS NOT NULL
    WHERE sc.site_id = ANY(@siteIds) AND ${where.join(" AND ")}
    ORDER BY look_sim DESC NULLS LAST, sc.id LIMIT @limit`, params);
}

// The sections (raw rows, as querySections) of the public sites `siteIds` that
// match the filters in `input` (no `q`; `section` is the section's own type),
// with their screen's theme and palette, the site's styles and industry, and
// the similarity of the section's image vector to `img` (visual_sim is always
// null, see matchSiteSignals).
export function matchSections(siteIds, input = {}, { img = null, model }) {
  if (!siteIds.length) return [];
  const f = cleanFilters({ ...input, q: "" });
  const params = { siteIds, model, limit: MATCH_ROWS };
  if (img) params.img = img;
  const where = screenWhere({ ...f, section: "" }, params);
  if (f.section) { params.type = f.section; where.push("x.type = @type"); }
  return all(`
    SELECT x.*, sc.platform, sc.theme AS screen_theme, sc.palette AS screen_palette, sc.tokens AS screen_tokens, p.pattern, p.path, p.url AS page_url,
      s.domain, s.name AS site_name, s.style AS site_style, s.industry AS site_industry, ${SECTION_EMBEDDED},
      NULL::float8 AS visual_sim, ${img ? ownSimilarity("@img") : "NULL::float8"} AS look_sim
    FROM sections x JOIN screens sc ON sc.id = x.screen_id JOIN sites s ON s.id = x.site_id LEFT JOIN pages p ON p.id = sc.page_id
    LEFT JOIN embeddings e ON e.id = x.id AND e.model = @model AND e.embedding IS NOT NULL
    WHERE sc.site_id = ANY(@siteIds) AND ${where.join(" AND ")}
    ORDER BY look_sim DESC NULLS LAST, x.id LIMIT @limit`, params);
}

// Newest first, or best match first for a full-text `q`. The ranked join
// replaces screenWhere's own `q` condition.
export async function queryScreens(input = {}, { cursor, limit, page: num } = {}, { raw = false } = {}) {
  const f = cleanFilters(input);
  if (f.q) await ensureIndex();
  const params = {};
  const where = screenWhere(f, params, { ranked: true });
  const hits = !!params.fts;
  const from = `FROM screens sc JOIN sites s ON s.id = sc.site_id LEFT JOIN pages p ON p.id = sc.page_id ${hits ? "JOIN hits h ON h.page_id = sc.page_id" : ""}`;
  const res = await page({
    select: `${hits ? HITS : ""}SELECT ${SCREEN_COLS}, ${hits ? "h.score" : "sc.captured_at"} AS sort_key ${from}`,
    count: `${hits ? HITS : ""}SELECT COUNT(*) AS n ${from}`,
    where, params, cursor, limit: clampLimit(limit, 36), num, size: 48,
    keyExpr: hits ? "h.score" : "COALESCE(sc.captured_at, '')", idExpr: "sc.id", scored: hits,
  });
  if (!raw) res.items = res.items.map(screenOut);
  return res;
}

export async function querySections(input = {}, { cursor, limit, page: num } = {}, { raw = false } = {}) {
  const f = cleanFilters(input);
  if (f.q) await ensureIndex();
  const params = {};
  const where = screenWhere({ ...f, section: "" }, params, { ranked: true });
  const hits = !!params.fts;
  if (f.section) { params.type = f.section; where.push("x.type = @type"); }
  const from = `FROM sections x JOIN screens sc ON sc.id = x.screen_id JOIN sites s ON s.id = x.site_id
    LEFT JOIN pages p ON p.id = sc.page_id ${hits ? "JOIN hits h ON h.page_id = sc.page_id" : ""}`;
  const res = await page({
    select: `${hits ? HITS : ""}SELECT x.*, sc.platform, ${hits ? "h.score" : "sc.captured_at"} AS sort_key, p.pattern, p.path, p.url AS page_url, s.domain, s.name AS site_name, ${SECTION_EMBEDDED} ${from}`,
    count: `${hits ? HITS : ""}SELECT COUNT(*) AS n ${from}`,
    where, params, cursor, limit: clampLimit(limit, 36), num, size: 48,
    keyExpr: hits ? "h.score" : "COALESCE(sc.captured_at, '')", idExpr: "x.id", scored: hits,
  });
  if (!raw) res.items = res.items.map(sectionOut);
  return res;
}

// One public site with all its pages, screens and sections, or null.
export async function querySite(id, { raw = false } = {}) {
  if (!(await isPublicSite(id))) return null;
  const [s, screens, sections, pages] = await Promise.all([
    get(`SELECT s.*, ${ACCELERATORS_COL} FROM sites s WHERE s.id = @id`, { id }),
    all(`
      SELECT ${SCREEN_COLS} FROM screens sc JOIN sites s ON s.id = sc.site_id LEFT JOIN pages p ON p.id = sc.page_id
      WHERE sc.site_id = @id ORDER BY (p.path = '/') DESC NULLS LAST, p.path, sc.platform`, { id }),
    all(`
      SELECT x.*, sc.platform, p.pattern, p.path, p.url AS page_url, s.domain, s.name AS site_name, ${SECTION_EMBEDDED}
      FROM sections x JOIN screens sc ON sc.id = x.screen_id JOIN sites s ON s.id = x.site_id LEFT JOIN pages p ON p.id = sc.page_id
      WHERE x.site_id = @id ORDER BY (p.path = '/') DESC NULLS LAST, p.path, x.y`, { id }),
    all("SELECT id, path, url, pattern, title, captured_at, imagery, imagery_secondary, hero_image FROM pages WHERE site_id = @id ORDER BY (path = '/') DESC NULLS LAST, path", { id }),
  ]);
  if (raw) return { site: s, pages, screens, sections };
  return {
    ...siteOut(s),
    pages: pages.map((p) => ({ id: p.id, path: p.path, url: p.url, pattern: p.pattern, title: p.title, capturedAt: p.captured_at })),
    screens: screens.map(screenOut),
    sections: sections.map(sectionOut),
  };
}

/* ---------- Saved designs (likes) ---------- */

// The like target for a save request: { target, siteId, pageId, platform } when
// `siteId` is a public site and, with `pageId`, that page is the site's and has
// a screen on `platform`. Null otherwise.
export async function likeTargetOf({ siteId, pageId = null, platform = null }) {
  if (!(await isPublicSite(siteId))) return null;
  if (!pageId) return platform ? null : { target: `site:${siteId}`, siteId, pageId: null, platform: null };
  if (!PLATFORMS.some((p) => p.id === platform)) return null;
  const has = await get("SELECT 1 FROM screens WHERE page_id = @pageId AND site_id = @siteId AND platform = @platform LIMIT 1", { pageId, siteId, platform });
  return has ? { target: `page:${pageId}:${platform}`, siteId, pageId, platform } : null;
}

// What `userId` saved, newest save first: { sites, screens } in the browse
// shapes, each with its like `target`. Saves of sites that are no longer public,
// or of pages with no screen left on that platform, are left out.
export function queryLikes(userId) {
  return savedDesigns("likes", "user_id", userId);
}

// The saved sites and pages in `table` (likes or board_items) whose `col` is
// `key`, newest first, shaped as in queryLikes. Hidden items stay stored.
async function savedDesigns(table, col, key) {
  const params = { key };
  const pub = publicSites(params);
  const [sites, screens] = await Promise.all([
    all(`
      SELECT s.*, ${ACCELERATORS_COL}, l.target, l.created_at AS saved_at FROM ${table} l JOIN sites s ON s.id = l.site_id
      WHERE l.${col} = @key AND l.page_id IS NULL AND ${pub}
      ORDER BY l.created_at DESC, l.target`, params),
    all(`
      SELECT * FROM (
        SELECT DISTINCT ON (l.target) ${SCREEN_COLS}, l.target, l.created_at AS saved_at
        FROM ${table} l JOIN screens sc ON sc.page_id = l.page_id AND sc.platform = l.platform
        JOIN sites s ON s.id = sc.site_id LEFT JOIN pages p ON p.id = sc.page_id
        WHERE l.${col} = @key AND ${pub}
        ORDER BY l.target, sc.captured_at DESC NULLS LAST, sc.id
      ) t ORDER BY saved_at DESC, target`, params),
  ]);
  return {
    sites: await Promise.all(sites.map(async (s) => ({ ...(await withCover(s, {})), target: s.target }))),
    screens: screens.map((r) => ({ ...screenOut(r), target: r.target })),
  };
}

/* ---------- Boards ---------- */

// The fields of a board its owner sees. The public view (querySharedBoard) gets
// only the name.
const boardOut = (b) => ({ id: b.id, name: b.name, isPublic: b.is_public, shareId: b.share_id, createdAt: b.created_at, updatedAt: b.updated_at });

// `userId`'s boards, last changed first, each with how many of its items are
// public and a cover (the newest public item's small image). With a like-style
// `target`, each board also says whether it holds that target (`has`).
export async function queryBoards(userId, target = null) {
  const params = { userId, target };
  const pub = publicSites(params);
  const rows = await all(`
    SELECT b.*,
      (SELECT count(*) FROM board_items i JOIN sites s ON s.id = i.site_id WHERE i.board_id = b.id AND ${pub}
        AND (i.page_id IS NULL OR EXISTS (SELECT 1 FROM screens sc WHERE sc.page_id = i.page_id AND sc.platform = i.platform))) AS item_count,
      EXISTS (SELECT 1 FROM board_items i WHERE i.board_id = b.id AND i.target = @target) AS has,
      cov.sm_path, cov.captured_at AS cover_at, cov.platform AS cover_platform
    FROM boards b
    LEFT JOIN LATERAL (
      SELECT sc.sm_path, sc.captured_at, sc.platform FROM board_items i JOIN sites s ON s.id = i.site_id
      JOIN LATERAL (
        SELECT sc.* FROM screens sc LEFT JOIN pages p ON p.id = sc.page_id
        WHERE sc.site_id = i.site_id AND (i.page_id IS NULL OR (sc.page_id = i.page_id AND sc.platform = i.platform))
        ORDER BY (sc.platform = 'desktop') DESC, (p.path = '/') DESC NULLS LAST, sc.captured_at DESC NULLS LAST, sc.id LIMIT 1
      ) sc ON true
      WHERE i.board_id = b.id AND ${pub}
      ORDER BY i.created_at DESC, i.target LIMIT 1
    ) cov ON true
    WHERE b.user_id = @userId
    ORDER BY b.updated_at DESC, b.id`, params);
  return rows.map((b) => ({
    ...boardOut(b), count: b.item_count,
    cover: b.sm_path ? { sm: shot(b.sm_path, b.cover_at), platform: b.cover_platform } : null,
    ...(target ? { has: b.has } : {}),
  }));
}

// One of the owner's boards (a row from getOwnBoard) with its public items.
export async function queryOwnBoard(board) {
  return { board: boardOut(board), ...(await savedDesigns("board_items", "board_id", board.id)) };
}

// A public board (a row from getPublicBoard) for anyone: its name and its public
// items. Nothing about the owner: users.name comes from Google unasked, so it is
// not a display name anyone chose to publish.
export async function querySharedBoard(board) {
  return {
    board: { name: board.name, updatedAt: board.updated_at },
    ...(await savedDesigns("board_items", "board_id", board.id)),
  };
}

// The taxonomy with how many public items carry each value, for the filter menus.
export async function libraryMeta() {
  const params = {};
  const pub = publicSites(params);
  const tally = async (sql) => Object.fromEntries((await all(sql, params)).map((r) => [r.k, r.n]));
  const screensFrom = `FROM screens sc JOIN sites s ON s.id = sc.site_id LEFT JOIN pages p ON p.id = sc.page_id WHERE ${pub}`;
  const [byPlatform, byPattern, byType, byIndustry, byColor, byTheme, byCountry, byStyle, byAccel, byImagery] = await Promise.all([
    tally(`SELECT sc.platform AS k, COUNT(*) AS n ${screensFrom} GROUP BY 1`),
    tally(`SELECT p.pattern AS k, COUNT(*) AS n ${screensFrom} GROUP BY 1`),
    tally(`SELECT x.type AS k, COUNT(*) AS n FROM sections x JOIN sites s ON s.id = x.site_id WHERE ${pub} GROUP BY 1`),
    tally(`SELECT s.industry AS k, COUNT(*) AS n FROM sites s WHERE ${pub} AND EXISTS (SELECT 1 FROM screens sc WHERE sc.site_id = s.id) GROUP BY 1`),
    tally(`SELECT sc.hue_bucket AS k, COUNT(*) AS n ${screensFrom} GROUP BY 1`),
    tally(`SELECT sc.theme AS k, COUNT(*) AS n ${screensFrom} GROUP BY 1`),
    tally(`SELECT s.country AS k, COUNT(*) AS n FROM sites s WHERE ${pub} AND EXISTS (SELECT 1 FROM screens sc WHERE sc.site_id = s.id) GROUP BY 1`),
    // Sites per style (a site has one or two).
    tally(`SELECT st AS k, COUNT(*) AS n FROM sites s CROSS JOIN unnest(s.style) AS st WHERE ${pub} AND EXISTS (SELECT 1 FROM screens sc WHERE sc.site_id = s.id) GROUP BY 1`),
    // Sites per accelerator program.
    tally(`SELECT a.program AS k, COUNT(*) AS n FROM site_accelerators a JOIN sites s ON s.id = a.site_id WHERE ${pub} AND EXISTS (SELECT 1 FROM screens sc WHERE sc.site_id = s.id) GROUP BY 1`),
    // Captured pages per image treatment, primary or secondary (what the imagery filter matches).
    tally(`SELECT im AS k, COUNT(*) AS n FROM pages p JOIN sites s ON s.id = p.site_id
      CROSS JOIN unnest(array_prepend(p.imagery, COALESCE(p.imagery_secondary, '{}'::text[]))) AS im
      WHERE ${pub} AND p.imagery IS NOT NULL AND EXISTS (SELECT 1 FROM screens sc WHERE sc.page_id = p.id) GROUP BY 1`),
  ]);
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  return {
    totals: { sites: sum(byIndustry), screens: sum(byPlatform), sections: sum(byType) },
    platforms: PLATFORMS.map((p) => ({ value: p.id, label: p.label, count: byPlatform[p.id] || 0 })),
    patterns: PAGE_PATTERNS.map((v) => ({ value: v, label: v, count: byPattern[v] || 0 })),
    sections: SECTION_TYPES.map((v) => ({ value: v, label: v, count: byType[v] || 0 })),
    industries: INDUSTRIES.map((v) => ({ value: v, label: v, count: byIndustry[v] || 0 })),
    colors: COLOR_BUCKETS.map((c) => ({ value: c.id, label: c.label, swatch: c.swatch, count: byColor[c.id] || 0 })),
    themes: THEMES.map((t) => ({ value: t.id, label: t.label, count: byTheme[t.id] || 0 })),
    styles: STYLES.map((st) => ({ value: st.id, label: st.label, count: byStyle[st.id] || 0 })),
    imagery: IMAGERY.map((i) => ({ value: i.id, label: i.label, count: byImagery[i.id] || 0 })),
    accelerators: ACCELERATORS.map((a) => ({ value: a.id, label: a.label, count: byAccel[a.id] || 0 })),
    // Only countries with public sites, by region and then name.
    countries: Object.keys(byCountry).filter(isCountryCode)
      .map((code) => ({ value: code, label: countryName(code), region: regionOf(code), count: byCountry[code] }))
      .sort((a, b) => REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region) || a.label.localeCompare(b.label)),
  };
}

// Up to `limit` suggestions for a partly typed query: page patterns, section
// types and industries whose words start with every typed word (only values
// public items carry), then the best-matching sites (name and domain weigh most). Each is
// { kind: "pattern" | "section" | "industry" | "site", value, label, sub }.
export async function querySuggest(q, limit = 8) {
  const text = String(q || "").trim().slice(0, 100);
  if (!text) return { items: [] };
  const params = {};
  const pub = publicSites(params);
  const present = async (sql) => new Set((await all(sql, params)).map((r) => Object.values(r)[0]));
  const words = text.toLowerCase().split(/\s+/);
  const fits = (label) => {
    const parts = label.toLowerCase().split(/[\s&/-]+/);
    return words.every((w) => parts.some((p) => p.startsWith(w))) || label.toLowerCase().startsWith(text.toLowerCase());
  };
  const terms = (await Promise.all([
    ["pattern", PAGE_PATTERNS, `SELECT DISTINCT p.pattern FROM pages p JOIN sites s ON s.id = p.site_id WHERE ${pub}`, "Page pattern"],
    ["section", SECTION_TYPES, `SELECT DISTINCT x.type FROM sections x JOIN sites s ON s.id = x.site_id WHERE ${pub}`, "Section"],
    ["industry", INDUSTRIES, `SELECT DISTINCT s.industry FROM sites s WHERE ${pub}`, "Industry"],
  ].map(async ([kind, list, sql, sub]) => {
    const matches = list.filter(fits);
    if (!matches.length) return [];
    const has = await present(sql);
    return matches.filter((v) => has.has(v)).map((v) => ({ kind, value: v, label: v, sub }));
  }))).flat().slice(0, Math.ceil(limit / 2));

  const fts = searchQuery(text);
  let rows;
  if (fts) {
    await ensureIndex();
    params.fts = fts;
    rows = await all(`
      ${HITS}SELECT s.id, s.name, s.domain, s.industry, max(h.score) AS score
      FROM hits h JOIN sites s ON s.id = h.site_id
      WHERE ${pub}
      GROUP BY s.id ORDER BY score DESC LIMIT @n`, { ...params, n: limit - terms.length });
  } else {
    params.q = likeArg(text);
    rows = await all(`
      SELECT s.id, s.name, s.domain, s.industry FROM sites s
      WHERE (s.name ILIKE @q ESCAPE '\\' OR s.domain ILIKE @q ESCAPE '\\') AND ${pub}
        AND EXISTS (SELECT 1 FROM screens sc WHERE sc.site_id = s.id)
      ORDER BY s.name LIMIT @n`, { ...params, n: limit - terms.length });
  }
  const sites = rows.map((s) => ({ kind: "site", value: s.id, label: s.name || s.domain, sub: [s.domain, s.industry].filter(Boolean).join(" · ") }));
  return { items: [...terms, ...sites] };
}
