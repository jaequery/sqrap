// The agent API (app/api/v1): bearer-key check, daily quota, and the record
// shapes agents get. Server only. Reads go through lib/queries.js, so only
// public sites (approved, not opted out) ever come back.
//
// Every record carries the source `domain` and `sourceUrl`. Images are the
// agent tiles (db/migrations/007), the small `sm` thumbnails and, since every
// caller here holds an API key, `fullUrl` (the whole page, or a section's own
// full-size crop) and `lgUrl` (the large first-screen shot) of public,
// non-opted-out sites. /shots still 404s for a site that is not public. The
// markdown catalog (lib/agent-catalog.js) takes the same key through agentText.
import { chargeCall, recordUsage } from "./agent-quota.js";
import { apiKeyOf, publicOrigin } from "./auth.js";
import { all, get, getSiteByDomain } from "./db.js";
import {
  EMBED_MODEL, TEXT_EMBED_MODEL, embedImages, embeddingOf, EmbeddingsDisabled, EmbeddingsUnavailable, embedTexts, nearest, nearestToId, normalizeUpload, vectorText,
} from "./embeddings.js";
import {
  cleanFilters, coverScreen, hasSiteTextVectors, isPublicSite, matchingScreen, matchScreens, matchSections, matchSiteSignals, queryBriefSites, querySections, querySite,
  queryScreens, querySites, sitesByIds,
} from "./queries.js";
import { SCORE_KEYS } from "../pipeline/judge/schema.js";
import { acceleratorsOut, IMAGERY, INDUSTRIES, PAGE_PATTERNS, PLATFORMS, SECTION_TYPES, STYLES, THEMES } from "./taxonomy.js";
import { outlineLine, outlineOf } from "./outline.js";
import { tokensOf } from "./tokens.js";

// What the API sends with a successful read. Vercel's CDN does not cache a
// request that carries Authorization, so every call still reaches the quota;
// s-maxage lets other shared caches (a caller's proxy) hold a key's response
// for a few minutes, even past revocation or the quota.
const CACHE = "s-maxage=300, stale-while-revalidate=600";

const VIEWPORT_WIDTH = { desktop: 1440, mobile: 390 };
const FILTERS = ["platform", "pattern", "section", "industry", "color", "theme", "style", "imagery", "country"];

/* ---------- Responses ---------- */

export function apiError(status, code, message, headers = {}) {
  return Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

// A caller mistake (bad filter value); its message is safe to send back.
export class BadRequest extends Error {}
// An upload over IMAGE_UPLOAD.maxBytes.
export class TooLarge extends Error {}

// A screenshot sent to find_similar: at most maxBytes, and it counts as `calls`
// calls against the key's daily quota.
export const IMAGE_UPLOAD = Object.freeze({ maxBytes: 2 * 1024 * 1024, calls: 5 });

// What every refusal for a missing or invalid key says.
export const needKeyMessage = (origin) =>
  `Reading Sqrap's designs needs an account and its API key. Create an account at ${origin}/#/connect, copy the prompt, and send the key as "Authorization: Bearer <key>".`;

// The API key a request carries: { key } when it is valid, else { response }
// with the 401 (or 503 when the keys cannot be read), built by `error` (apiError's
// signature).
export async function requireKey(request, error = apiError) {
  let key;
  try {
    key = await apiKeyOf(request);
  } catch (err) {
    console.error(err);
    return { response: error(503, "unavailable", "The API is unavailable right now. Try again later.") };
  }
  if (!key) return { response: error(401, "unauthorized", needKeyMessage(publicOrigin(request)), { "WWW-Authenticate": 'Bearer realm="sqrap"' }) };
  return { key };
}

// The daily-quota message for a key that has used up `limit` calls.
export const quotaMessage = (limit) => `This key has used its ${limit} calls for today (UTC). Try again after midnight UTC.`;

// Checks the bearer key, counts the call (or `calls` calls) against the key's
// daily quota as `name`, then answers `{ data }` with what `fn` returns (404 for
// null). Only a successful answer counts as weekly usage.
export async function agentResponse(request, name, fn, { calls = 1 } = {}) {
  const { key, response } = await requireKey(request);
  if (!key) return response;
  const quota = await chargeCall(key.id, { calls });
  const limits = { "X-RateLimit-Limit": String(quota.limit), "X-RateLimit-Remaining": String(quota.remaining) };
  if (!quota.ok) {
    return apiError(429, "rate_limited", quotaMessage(quota.limit),
      { ...limits, "Retry-After": String(quota.retryAfter) });
  }
  try {
    const data = await fn(publicOrigin(request));
    if (data == null) return apiError(404, "not_found", "Not found", limits);
    await recordUsage(key.id, name);
    return Response.json({ data }, { headers: { ...limits, "Cache-Control": CACHE, Vary: "Authorization" } });
  } catch (err) {
    if (err instanceof BadRequest) return apiError(400, "bad_request", err.message, limits);
    if (err instanceof TooLarge) return apiError(413, "too_large", err.message, limits);
    if (err instanceof EmbeddingsDisabled) return apiError(503, "unavailable", "Similarity search and brief matching are unavailable right now. Try again later.", limits);
    console.error(err);
    return apiError(500, "server_error", "Could not read the library", limits);
  }
}

// The same key check, quota and usage count for an endpoint that answers text of
// `contentType` (/designs.md, /designs/<ref>.md, /llms-full.txt), errors included.
// `fn(origin)` returns the text, or null for a 404 that says `notFound(origin)`.
// Every answer is `private, no-store`, so no cache can hand one caller's keyed
// response to a caller without a key.
const TEXT_TITLES = { 400: "Bad request", 401: "API key needed", 404: "Not found", 429: "Daily limit reached", 500: "Error", 503: "Unavailable" };
export async function agentText(request, name, contentType, fn, { notFound = () => "Not found." } = {}) {
  const reply = (body, status, headers = {}) =>
    new Response(body, { status, headers: { "Content-Type": contentType, "Cache-Control": "private, no-store", Vary: "Authorization", ...headers } });
  const error = (status, _code, message, headers) => reply(`# ${TEXT_TITLES[status]}\n\n${message}\n`, status, headers);
  const { key, response } = await requireKey(request, error);
  if (!key) return response;
  const quota = await chargeCall(key.id);
  const limits = { "X-RateLimit-Limit": String(quota.limit), "X-RateLimit-Remaining": String(quota.remaining) };
  if (!quota.ok) return error(429, "rate_limited", quotaMessage(quota.limit), { ...limits, "Retry-After": String(quota.retryAfter) });
  const origin = publicOrigin(request);
  try {
    const text = await fn(origin);
    if (text == null) return error(404, "not_found", notFound(origin), limits);
    await recordUsage(key.id, name);
    return reply(text, 200, limits);
  } catch (err) {
    if (err instanceof BadRequest) return error(400, "bad_request", err.message, limits);
    console.error(err);
    return error(500, "server_error", "Could not read the library. Try again later.", limits);
  }
}

// Filters and paging from the query string. A filter value outside the
// taxonomy is a 400 rather than silently ignored.
export function agentListArgs(request) {
  const sp = new URL(request.url).searchParams;
  const input = { q: sp.get("q") || "" };
  for (const k of FILTERS) input[k] = sp.get(k) || "";
  if (!input.section && sp.get("type")) input.section = sp.get("type");
  checkFilters(input, "GET /api/v1/filters");
  return [input, { cursor: sp.get("cursor") || null, limit: sp.get("limit") }];
}

// Throws BadRequest when a filter value in `input` is outside the taxonomy;
// `lister` names where the caller finds the values.
export function checkFilters(input, lister) {
  const clean = cleanFilters(input);
  const bad = FILTERS.filter((k) => input[k] && clean[k] !== input[k]);
  if (bad.length) {
    const choices = { pattern: PAGE_PATTERNS, section: SECTION_TYPES, industry: INDUSTRIES, imagery: IMAGERY.map((i) => i.id) };
    const valid = bad.filter((key) => choices[key]).map((key) => `${key}: ${choices[key].join(", ")}`).join("; ");
    throw new BadRequest(`Unknown value for ${bad.join(", ")}. ${valid ? `Valid values — ${valid}. ` : ""}${lister} lists the values.`);
  }
}

/* ---------- Shapes ---------- */

const parseJson = (text, fallback) => {
  try {
    return JSON.parse(text || "null") ?? fallback;
  } catch {
    return fallback;
  }
};

const shotUrl = (origin, rel, version) =>
  rel ? `${origin}/shots/${rel}${version ? `?v=${encodeURIComponent(version)}` : ""}` : null;

// The design judge's verdict. It looks only at the home page's first screens,
// so it says nothing about any other page.
function homePageJudge(site) {
  const notes = parseJson(site.quality_notes, {});
  if (!notes.scores) return null;
  return {
    scope: "Home page, first screens (desktop and mobile) only",
    scores: Object.fromEntries(SCORE_KEYS.map((k) => [k, notes.scores[k] ?? null])),
    reasons: (Array.isArray(notes.reasons) ? notes.reasons : []).slice(0, 3),
  };
}

const siteUrl = (s) => s.url || `https://${s.domain}/`;

// `accelerators` ([{ program, name, batch, label, url }]) from a site row's
// accelerators column (lib/queries.js ACCELERATORS_COL), plus the deprecated
// `ycBatch`/`ycUrl` from its YC entry for clients from before it.
export function acceleratorFields(s) {
  const accelerators = acceleratorsOut(s.accelerators);
  const yc = accelerators.find((a) => a.program === "yc");
  return { accelerators, ycBatch: yc?.batch ?? null, ycUrl: yc?.url ?? null };
}

function siteShape(s) {
  return {
    id: s.id, name: s.name || s.domain, domain: s.domain, sourceUrl: siteUrl(s),
    tagline: s.tagline, description: s.description, industry: s.industry, country: s.country, style: s.style ?? [],
    ...acceleratorFields(s),
    capturedAt: s.captured_at, homePageJudge: homePageJudge(s),
  };
}

// Agent tiles of the given screens and sections: Map of owner id → [{ path, width, height }], top first.
async function agentTiles(screenIds, sectionIds) {
  const tiles = new Map();
  if (!screenIds.length && !sectionIds.length) return tiles;
  const rows = await all(`
    SELECT path, screen_id, section_id, width, height FROM agent_images
    WHERE screen_id = ANY(@screenIds) OR section_id = ANY(@sectionIds) ORDER BY tile`, { screenIds, sectionIds });
  for (const r of rows) {
    const owner = r.screen_id ?? r.section_id;
    if (!tiles.has(owner)) tiles.set(owner, []);
    tiles.get(owner).push(r);
  }
  return tiles;
}

// 0-based place of each section on its screen, top to bottom.
async function sectionPositions(screenIds) {
  if (!screenIds.length) return new Map();
  const rows = await all(`
    SELECT id, row_number() OVER (PARTITION BY screen_id ORDER BY y NULLS LAST, id) - 1 AS position
    FROM sections WHERE screen_id = ANY(@screenIds)`, { screenIds });
  return new Map(rows.map((r) => [r.id, Number(r.position)]));
}

// The line a scout agent can forward word for word to a designer agent:
// "<site name> — <page URL> — <full-page image URL>". The image falls back to
// the large shot, then the best small image, when the full one is missing.
export const forwardLine = (name, pageUrl, image) => [name, pageUrl, image].filter(Boolean).join(" — ");

const images = (origin, tiles = [], sm, version) => ({
  agent: tiles.map((t) => ({ url: shotUrl(origin, t.path, version), width: t.width, height: t.height })),
  sm: shotUrl(origin, sm, version),
});

// A page row's image treatment (db/migrations/022): { imagery: { primary,
// secondary } | null, heroImage }, null until the page is labeled.
export const imageryOf = (r) => ({
  imagery: r?.imagery ? { primary: r.imagery, secondary: Array.isArray(r.imagery_secondary) ? r.imagery_secondary : [] } : null,
  heroImage: r?.imagery ? r.hero_image ?? null : null,
});

const topOnly = (r) => (r.agent_status === "top_only" ? { topOfPageOnly: true } : {});

function screenShape(r, ctx) {
  return {
    id: r.id, siteId: r.site_id, siteName: r.site_name || r.domain, domain: r.domain,
    sourceUrl: r.page_url || `https://${r.domain}${r.path || "/"}`,
    platform: r.platform, pattern: r.pattern, path: r.path, title: r.page_title,
    width: r.width, height: r.height,
    theme: r.theme, color: r.hue_bucket, dominant: r.dominant, palette: parseJson(r.palette, []),
    tokens: tokensOf(r.tokens),
    ...imageryOf(r),
    ...topOnly(r),
    images: images(ctx.origin, ctx.tiles.get(r.id), r.sm_path, r.captured_at),
    fullUrl: shotUrl(ctx.origin, r.full_path, r.captured_at), lgUrl: shotUrl(ctx.origin, r.lg_path, r.captured_at),
    // The page's sections top to bottom, each as one outline line with its crops.
    layout: ctx.layouts.get(r.id) ?? [],
  };
}

function sectionShape(r, ctx) {
  return {
    id: r.id, siteId: r.site_id, siteName: r.site_name || r.domain, domain: r.domain,
    sourceUrl: r.page_url || `https://${r.domain}${r.path || "/"}`,
    screenId: r.screen_id, type: r.type, platform: r.platform, pattern: r.pattern, path: r.path,
    position: ctx.positions.get(r.id) ?? null, y: r.y, height: r.height, width: VIEWPORT_WIDTH[r.platform] || 1440,
    outline: outlineOf(r.outline), layout: outlineLine(r.type, outlineOf(r.outline), r.height),
    ...topOnly(r),
    images: images(ctx.origin, ctx.tiles.get(r.id), r.sm_path),
    // The section's own full-size crop; sections have no large shot.
    fullUrl: shotUrl(ctx.origin, r.img_path),
  };
}

// The layout of the given screens: Map of screen id → [{ sectionId, type,
// line, sm, fullUrl }], top to bottom (lib/outline.js for the line).
export async function screenLayouts(origin, screenIds) {
  const layouts = new Map(screenIds.map((id) => [id, []]));
  if (!screenIds.length) return layouts;
  const rows = await all(`
    SELECT id, screen_id, type, height, outline, img_path, sm_path FROM sections
    WHERE screen_id = ANY(@screenIds) ORDER BY screen_id, y NULLS LAST, id`, { screenIds });
  for (const x of rows) {
    layouts.get(x.screen_id).push({
      sectionId: x.id, type: x.type, line: outlineLine(x.type, outlineOf(x.outline), x.height),
      sm: shotUrl(origin, x.sm_path), fullUrl: shotUrl(origin, x.img_path),
    });
  }
  return layouts;
}

async function context(origin, screens, sections) {
  const [tiles, positions, layouts] = await Promise.all([
    agentTiles(screens.map((r) => r.id), sections.map((r) => r.id)),
    sectionPositions([...new Set(sections.map((r) => r.screen_id))]),
    screenLayouts(origin, screens.map((r) => r.id)),
  ]);
  return { origin, tiles, positions, layouts };
}

/* ---------- Reads ---------- */

const listOut = (res, items) => ({ items, total: res.total, next: res.next });

export async function agentSites(origin, input, opts) {
  const res = await querySites(input, opts, { raw: true });
  const covers = res.items.flatMap((s) => [s.cover.desktop, s.cover.mobile].filter(Boolean));
  const ctx = await context(origin, covers, []);
  const cover = (r) => (r ? screenShape(r, ctx) : null);
  return listOut(res, res.items.map((s) => ({ ...siteShape(s), cover: { desktop: cover(s.cover.desktop), mobile: cover(s.cover.mobile) } })));
}

export async function agentScreens(origin, input, opts) {
  const res = await queryScreens(input, opts, { raw: true });
  const ctx = await context(origin, res.items, []);
  return listOut(res, res.items.map((r) => screenShape(r, ctx)));
}

export async function agentSections(origin, input, opts) {
  const res = await querySections(input, opts, { raw: true });
  const ctx = await context(origin, [], res.items);
  return listOut(res, res.items.map((r) => sectionShape(r, ctx)));
}

// The stored site id for an id or a domain ("stripe.com", "https://www.stripe.com/x").
// A subdomain does not fall back to its parent: blog.example.com is not example.com.
async function siteIdOf(ref) {
  const raw = String(ref || "").trim();
  if (!raw || raw.length > 300) return null;
  if (!raw.includes(".")) return raw;
  let host;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`).hostname;
  } catch {
    return null;
  }
  return (await getSiteByDomain(host))?.id ?? null;
}

// One public site by id or domain: its pages, and its screens each with their
// sections in page order (top to bottom). Null when it is not public.
export async function agentSite(origin, ref) {
  const id = await siteIdOf(ref);
  const raw = id && (await querySite(id, { raw: true }));
  if (!raw) return null;
  const ctx = await context(origin, raw.screens, raw.sections);
  const byScreen = new Map();
  for (const x of raw.sections) {
    if (!byScreen.has(x.screen_id)) byScreen.set(x.screen_id, []);
    byScreen.get(x.screen_id).push(sectionShape(x, ctx));
  }
  return {
    ...siteShape(raw.site),
    pages: raw.pages.map((p) => ({ id: p.id, path: p.path, sourceUrl: p.url || `https://${raw.site.domain}${p.path || "/"}`, pattern: p.pattern, title: p.title, ...imageryOf(p), capturedAt: p.captured_at })),
    screens: raw.screens.map((r) => ({
      ...screenShape(r, ctx),
      sections: (byScreen.get(r.id) || []).sort((a, b) => a.position - b.position),
    })),
  };
}

/* ---------- Similarity ---------- */

export const SIMILAR_KINDS = ["sections", "screens"];
export const SIMILAR_LIMIT = { default: 12, max: 48 };

// Sections or screens (`kind`) that look like the Sqrap section or screen `id`,
// or like `image` (an uploaded screenshot, a Buffer: embedded in memory and
// never stored), most similar first. Same shape as the searches, each item
// with a `similarity` (cosine, 1 is identical); there is one page only. `kind`
// defaults to the kind of `id`, else sections. An `id` query leaves out its own
// site. Null when `id` is not a public section or screen.
export async function agentSimilar(origin, { id, image, kind, type, platform, limit }) {
  if (!id === !image) throw new BadRequest("Send either an id (a section or screen id) or an image.");
  if (kind && !SIMILAR_KINDS.includes(kind)) throw new BadRequest(`kind must be one of ${SIMILAR_KINDS.join(", ")}.`);
  const filters = { section: type || "", platform: platform || "" };
  checkFilters(filters, "GET /api/v1/filters");
  const n = Number.parseInt(limit, 10);
  const opts = {
    type: filters.section, platform: filters.platform,
    limit: Number.isFinite(n) ? Math.min(Math.max(n, 1), SIMILAR_LIMIT.max) : SIMILAR_LIMIT.default,
  };
  let rows;
  if (id) {
    if (String(id).length > 100) throw new BadRequest("That id is too long.");
    const res = await nearestToId(String(id), { ...opts, kind });
    if (!res.ref) return null;
    if (!res.rows) {
      throw new BadRequest(res.ref.kind === "screens" && !res.ref.home
        ? "Only home-page screens are indexed for similarity. Use one of this page's sections, or send its image."
        : `That ${res.ref.kind.slice(0, -1)} has no image embedding (yet). Try again later, or send its image.`);
    }
    ({ kind, rows } = res);
  } else {
    const webp = await normalizeUpload(image);
    if (!webp) throw new BadRequest("The upload is not an image Sqrap can read (PNG, JPEG, WebP, GIF, AVIF or TIFF).");
    kind ||= "sections";
    const { vectors } = await embedWithin("find_similar", (signal) => embedImages([webp], { signal }));
    rows = await nearest(vectorText(vectors[0]), { ...opts, kind });
  }
  const ctx = kind === "sections" ? await context(origin, [], rows) : await context(origin, rows, []);
  const shape = kind === "sections" ? sectionShape : screenShape;
  return {
    kind,
    items: rows.map((r) => ({ ...shape(r, ctx), similarity: Math.round(r.similarity * 1e4) / 1e4 })),
    total: rows.length,
    next: null,
  };
}

/* ---------- Design brief ---------- */

export const BRIEF_LIMIT = Object.freeze({ min: 5, default: 6, max: 8 });
export const BRIEF_FILTERS = ["pattern", "industry", "theme", "style", "platform"];
// When fewer than BRIEF_LIMIT.min sites match, filters are dropped in this
// order (the page pattern last) until enough do.
const BRIEF_RELAX = ["style", "theme", "industry", "pattern"];

export const BRIEF_ABOUT = "Aggregated facts from Sqrap's library, not a critique or a recommendation: " +
  "each reference's captured palette and theme, the order of section types on the page (top to bottom), its styles, " +
  "and the scores Sqrap's design judge gave its home page's first screens.";

// The home-page screen embedding (pgvector text) of public site `siteId`, desktop first, or null.
async function homeEmbedding(siteId) {
  const row = await get(`
    SELECT e.embedding::text AS embedding FROM embeddings e JOIN screens sc ON sc.id = e.screen_id
    WHERE e.site_id = @siteId AND e.embedding IS NOT NULL AND e.model = @model
    ORDER BY (sc.platform = 'desktop') DESC, sc.id LIMIT 1`, { siteId, model: EMBED_MODEL });
  return row?.embedding ?? null;
}

// A brief's reference: a public section or screen id, or a site id or domain.
// { kind, siteId, embedding } (embedding null when there is none yet), or null.
// References are whole pages, so a section, or a screen without an embedding
// of its own, stands in with its site's home page.
async function briefReference(ref) {
  const raw = String(ref).trim();
  if (!raw || raw.length > 300) return null;
  const item = raw.length <= 100 ? await embeddingOf(raw) : null;
  if (item) {
    const own = item.kind === "screens" ? item.embedding : null;
    return { kind: item.kind.slice(0, -1), siteId: item.site_id, embedding: own ?? (await homeEmbedding(item.site_id)) };
  }
  const siteId = await siteIdOf(raw);
  if (!siteId || !(await isPublicSite(siteId))) return null;
  return { kind: "site", siteId, embedding: await homeEmbedding(siteId) };
}

const round = (x, d = 4) => (x == null ? null : Math.round(Number(x) * 10 ** d) / 10 ** d);

// 5 to 8 real pages for a page an agent is about to build: public sites whose
// screens match the goal's filters (pattern, industry, theme, style,
// platform), most similar to `reference` first when one is given, else the
// judge's best first. Each reference carries its source, the page that stands
// for it (a screen matching the filters, desktop and home first), that
// page's palette, theme and section order, the site's styles and its home-page
// judge scores. `lister` names where the caller finds the filter values.
export async function agentBrief(origin, goal = {}, { lister = "GET /api/v1/filters" } = {}) {
  const filters = Object.fromEntries(BRIEF_FILTERS.map((k) => [k, String(goal[k] || "")]));
  checkFilters(filters, lister);
  const n = Number.parseInt(goal.limit, 10);
  const limit = Number.isFinite(n) ? Math.min(Math.max(n, BRIEF_LIMIT.min), BRIEF_LIMIT.max) : BRIEF_LIMIT.default;

  let reference = null;
  if (goal.reference) {
    reference = await briefReference(goal.reference);
    if (!reference) throw new BadRequest("No public site, section or screen matches the reference. Pass a site domain or the id of a search result.");
  }
  const vec = reference?.embedding ?? null;

  // Strict matches first; then, while there are too few, the next filter is
  // dropped and the list is topped up, each addition saying what it misses.
  const picked = [];
  const relaxed = [];
  const active = { ...filters };
  const exclude = () => [...picked.map((p) => p.row.id), ...(reference ? [reference.siteId] : [])];
  for (;;) {
    const rows = await queryBriefSites(active, { vec, model: EMBED_MODEL, exclude: exclude(), limit: limit - picked.length });
    picked.push(...rows.map((row) => ({ row, relaxed: [...relaxed], filters: { ...active } })));
    if (picked.length >= BRIEF_LIMIT.min) break;
    const drop = BRIEF_RELAX.find((k) => active[k]);
    if (!drop) break;
    active[drop] = "";
    relaxed.push(drop);
  }

  // The page that stands for each site: a screen matching the filters it was
  // picked with, else (one whose relaxed filters were dropped) its cover.
  const platform = filters.platform || "desktop";
  const pages = await Promise.all(picked.map(async (p) => (await matchingScreen(p.row.id, p.filters))
    ?? (await coverScreen(p.row.id, platform, filters.pattern)) ?? (filters.platform ? null : await coverScreen(p.row.id, "mobile", filters.pattern))));
  const ctx = await context(origin, pages.filter(Boolean), []);

  const references = picked.map(({ row: s, relaxed: missed }, i) => {
    const page = pages[i] && screenShape(pages[i], ctx);
    const judge = homePageJudge(s);
    return {
      site: s.name || s.domain, domain: s.domain, siteId: s.id, sourceUrl: page?.sourceUrl ?? siteUrl(s),
      industry: s.industry, country: s.country, style: s.style ?? [], ...acceleratorFields(s),
      page: page && {
        screenId: page.id, pattern: page.pattern, path: page.path, platform: page.platform,
        theme: page.theme, color: page.color, palette: page.palette, tokens: page.tokens, imagery: page.imagery, heroImage: page.heroImage,
        sectionOrder: page.layout.map((x) => x.type || "Other"), layout: page.layout,
        image: page.images.agent[0]?.url || page.images.sm, fullUrl: page.fullUrl, lgUrl: page.lgUrl,
      },
      homePageJudge: judge && { scope: judge.scope, quality: s.quality ?? null, scores: judge.scores },
      ...(vec ? { similarity: round(s.similarity) } : {}),
      ...(missed.length ? { relaxed: missed } : {}),
    };
  });

  return {
    about: BRIEF_ABOUT,
    goal: Object.fromEntries(Object.entries({ ...filters, reference: goal.reference || "" }).filter(([, v]) => v)),
    rankedBy: vec ? "visual similarity of their home pages to the reference" : "the design judge's home-page quality",
    ...(reference && !vec ? { note: "The reference has no image embedding yet, so the references are ranked by quality instead." } : {}),
    ...(relaxed.length ? { relaxed } : {}),
    summary: briefSummary(references),
    references,
  };
}

// Counts across the references: themes, styles, and the section types at
// least half of their pages have, in their usual order (mean relative position).
function briefSummary(refs) {
  const count = (values) => values.reduce((o, v) => ((o[v] = (o[v] || 0) + 1), o), {});
  const pages = refs.map((r) => r.page).filter(Boolean);
  const spots = new Map();
  for (const p of pages) {
    const seen = new Set();
    p.sectionOrder.forEach((type, i) => {
      if (seen.has(type)) return;
      seen.add(type);
      if (!spots.has(type)) spots.set(type, []);
      spots.get(type).push(p.sectionOrder.length > 1 ? i / (p.sectionOrder.length - 1) : 0);
    });
  }
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return {
    references: refs.length,
    themes: count(pages.map((p) => p.theme).filter(Boolean)),
    styles: count(refs.flatMap((r) => r.style)),
    commonSectionOrder: [...spots].filter(([, xs]) => xs.length * 2 >= pages.length && pages.length)
      .sort((a, b) => mean(a[1]) - mean(b[1])).map(([type]) => type),
  };
}

/* ---------- Match a brief (find_designs) ---------- */

export const MATCH_KINDS = ["screens", "sections", "sites"];
export const MATCH_LIMIT = Object.freeze({ default: 12, max: 24 });
export const MATCH_BRIEF_MAX = 2000;
export const MATCH_FILTERS = ["pattern", "section", "industry", "theme", "style", "imagery", "platform"];
// When fewer than MATCH_MIN_SITES sites (or `limit`, if lower) match, filters
// are dropped in this order (the platform last) until enough do.
const MATCH_RELAX = ["imagery", "style", "theme", "industry", "section", "pattern", "platform"];
const MATCH_MIN_SITES = 6;
// Screens and sections come from the best-matching sites only.
const MATCH_CANDIDATE_SITES = 40;

// How a site's match is blended from its signals, each min-max normalised
// across the sites that match the filters for this brief (a missing vector
// counts 0), quality as the judge's 1-10 score over 10. A signal no site has
// (no site vectors made yet, no screenshot sent) drops out and the rest are
// scaled up to sum to 1.
//   text:    the brief's text vector vs the site's text vector (site_embeddings)
//   visual:  the brief's text vector vs the site's home-page screen images
//            (always missing: the text and image models are different spaces)
//   look:    the uploaded screenshot vs the site's home-page screen images
//   quality: the design judge's score, so strong designs win close calls
export const MATCH_WEIGHTS = Object.freeze({
  text: 0.5, visual: 0.3, look: 0.35, quality: 0.2,
});
// A screen's or section's match: its site's match, its own image against the
// brief (and screenshot), and whether its page pattern or section type is one
// the brief names.
// Only sections and home-page screens have their own image vector; an item
// without one counts as average (0.5) on that signal.
export const MATCH_ITEM_WEIGHTS = Object.freeze({ site: 0.65, image: 0.2, implied: 0.15 });

export const MATCH_ABOUT = "Real, public designs from Sqrap's library ranked by how well they match the brief: " +
  "the brief is embedded with BGE small (bge-small-en-v1.5) and compared with each site's text (what it is, its industry, styles and pages), " +
  "an optional screenshot is compared with the images of its pages and sections (SigLIP), blended with the design judge's quality score. " +
  "Not a critique or a recommendation: use them as references, and credit each source.";

// Words in a brief that point at a taxonomy value, besides the value itself.
const IMPLIED_WORDS = {
  pattern: {
    Home: ["landing page", "landing", "homepage", "home page"], Pricing: ["pricing", "plans"], "Sign up": ["signup", "sign-up", "register", "registration", "onboarding"],
    "Log in": ["login", "log-in", "sign in", "signin"], Docs: ["documentation", "docs"], Blog: ["blog"], Checkout: ["checkout"], Cart: ["cart", "basket"],
    "Product detail": ["product page", "product detail"], Changelog: ["changelog", "release notes"], Careers: ["careers", "jobs page"], Feed: ["feed", "timeline"],
    Post: ["thread", "member post", "forum post"], Profile: ["profile"], Submit: ["submit", "submission"], Leaderboard: ["leaderboard", "ranking", "rankings"],
  },
  section: {
    Navigation: ["navbar", "nav bar", "header", "menu"], Hero: ["hero"], "Logo cloud": ["logo cloud", "customer logos", "logos"], Features: ["features", "feature grid"],
    Testimonials: ["testimonials", "reviews"], "Pricing table": ["pricing table", "pricing tiers", "tiers"], FAQ: ["faq"],
    CTA: ["cta", "call to action"], Stats: ["stats", "metrics"], Team: ["team section", "meet the team", "our team"], Gallery: ["gallery", "showcase"],
    Newsletter: ["newsletter", "subscribe"], Footer: ["footer"], "Feed list": ["upvote", "upvotes", "voting", "link list"], Comments: ["comments", "replies"],
  },
  industry: {
    SaaS: ["saas", "b2b"], AI: ["ai", "llm", "machine learning", "chatbot"], "Developer tools": ["developer", "developers", "dev tool", "dev tools", "dev-tools", "devtools", "api", "sdk"],
    Finance: ["fintech", "finance", "bank", "banking", "payments", "invoicing", "accounting"], Crypto: ["crypto", "web3", "blockchain", "defi"],
    Health: ["health", "medical", "fitness", "wellness", "meditation", "therapy"], Education: ["education", "learning", "course", "courses", "school"],
    "E-commerce": ["ecommerce", "e-commerce", "online store", "shop", "storefront"], Fashion: ["fashion", "apparel", "clothing"],
    "Food & Drink": ["food", "restaurant", "recipe", "recipes", "coffee", "drink"], Travel: ["travel", "hotel", "booking", "trips"],
    "Real estate": ["real estate", "property", "rentals"], "Architecture & Interior": ["architecture", "interior", "furniture"],
    "Agency & Portfolio": ["agency", "portfolio", "studio"], "Media & Publishing": ["news", "magazine", "publishing", "newsletter", "media"],
    Music: ["music", "band", "audio"], Entertainment: ["entertainment", "games", "gaming", "movies", "streaming"], Automotive: ["automotive", "cars", "car"],
    Nonprofit: ["nonprofit", "non-profit", "charity"], Productivity: ["productivity", "notes", "todo", "calendar", "tasks"],
    "Community & Social": ["community", "social", "forum", "members-only", "members", "upvote", "upvotes", "link aggregator"],
  },
  theme: { dark: ["dark", "dark mode"], light: ["light", "light mode", "bright"] },
  style: {
    minimal: ["minimal", "minimalist", "clean", "simple"], editorial: ["editorial", "magazine"], brutalist: ["brutalist", "brutalism"],
    playful: ["playful", "fun", "friendly", "colorful"], corporate: ["corporate", "enterprise"], luxury: ["luxury", "premium", "elegant"],
    technical: ["technical", "developer-focused", "dense"], illustrative: ["illustrative", "illustrated", "illustrations"],
    "bold-type": ["bold type", "big type", "typographic"], retro: ["retro", "vintage", "nostalgic"], organic: ["organic", "natural", "earthy"],
    futuristic: ["futuristic", "sci-fi"],
  },
  platform: { mobile: ["mobile", "ios", "android", "phone"], desktop: ["desktop"] },
};
const IMPLIED_VALUES = {
  pattern: PAGE_PATTERNS, section: SECTION_TYPES, industry: INDUSTRIES,
  theme: THEMES.map((t) => t.id), style: STYLES.map((st) => st.id), platform: PLATFORMS.map((p) => p.id),
};
// Taxonomy values too common in prose to count as a hint by themselves ("blog
// post", "small team", "our product"); their synonyms above still count.
const AMBIGUOUS = new Set(["Other", "404", "Post", "Team", "Product"]);
const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Taxonomy values a brief names, by filter: { pattern: ["Pricing"], industry: [...], ... }.
// Word matches only, so a hint for refining filters rather than a guess at intent.
export function impliedFilters(brief) {
  const text = ` ${String(brief).toLowerCase().replace(/\s+/g, " ")} `;
  const out = {};
  for (const [key, values] of Object.entries(IMPLIED_VALUES)) {
    const hits = values.filter((v) => v !== "Other" && v !== "404" && [...(AMBIGUOUS.has(v) ? [] : [String(v).toLowerCase()]), ...(IMPLIED_WORDS[key][v] || [])]
      .some((w) => new RegExp(`(^|[^a-z0-9-])${escapeRe(w)}(?![a-z0-9]|-[a-z])`, "i").test(text)));
    if (hits.length) out[key] = hits;
  }
  return out;
}

// Min-max normaliser of `key` over `rows`: (row) => 0..1, 0 for a missing
// value, and whether any row has the value.
function normaliser(rows, key) {
  const xs = rows.map((r) => r[key]).filter((v) => v != null).map(Number);
  if (!xs.length) return { has: false, norm: () => 0 };
  const min = Math.min(...xs);
  const max = Math.max(...xs);
  return { has: true, norm: (r) => (r[key] == null ? 0 : max > min ? (Number(r[key]) - min) / (max - min) : 1) };
}

// Each row's site match (0..1) from its signals, per MATCH_WEIGHTS.
function scoreSites(rows) {
  const signals = {
    text: normaliser(rows, "text_sim"), visual: normaliser(rows, "visual_sim"), look: normaliser(rows, "look_sim"),
    quality: { has: rows.some((r) => r.quality != null), norm: (r) => (r.quality == null ? 0 : Math.min(Math.max(Number(r.quality) / 10, 0), 1)) },
  };
  const used = Object.keys(signals).filter((k) => signals[k].has);
  const sum = used.reduce((a, k) => a + MATCH_WEIGHTS[k], 0) || 1;
  for (const r of rows) r.match = used.reduce((a, k) => a + (MATCH_WEIGHTS[k] / sum) * signals[k].norm(r), 0);
  return used;
}

// Each item's match (0..1), per MATCH_ITEM_WEIGHTS: `siteMatch` of its site,
// its own image signals (visual and look averaged, normalised over `items`),
// and `fits(item)` for a pattern or section type the brief names. Returns the
// weights used (the image weight goes to the site when no item has a vector).
function scoreItems(items, siteMatch, fits) {
  const visual = normaliser(items, "visual_sim");
  const look = normaliser(items, "look_sim");
  const own = (sig, r, key) => (r[key] == null ? 0.5 : sig.norm(r));
  const image = (r) => (look.has ? (own(visual, r, "visual_sim") + own(look, r, "look_sim")) / 2 : own(visual, r, "visual_sim"));
  const w = { ...MATCH_ITEM_WEIGHTS };
  if (!visual.has && !look.has) { w.site += w.image; w.image = 0; }
  for (const r of items) r.match = w.site * (siteMatch.get(r.site_id) ?? 0) + w.image * image(r) + w.implied * (fits(r) ? 1 : 0);
  return w;
}

// The best `limit` items, at most one per site first, then two, then three.
// Items that fit every filter first (fewest relaxed filters), then best match.
const byTierThenMatch = (a, b) => (a.relaxed?.length ?? 0) - (b.relaxed?.length ?? 0) || b.match - a.match || String(a.id).localeCompare(String(b.id));

export function diversify(items, limit) {
  const sorted = [...items].sort(byTierThenMatch);
  const picked = [];
  const taken = new Set();
  for (let cap = 1; cap <= 3 && picked.length < limit; cap++) {
    const perSite = new Map();
    for (const r of picked) perSite.set(r.site_id, (perSite.get(r.site_id) || 0) + 1);
    for (const r of sorted) {
      if (picked.length >= limit) break;
      if (taken.has(r.id) || (perSite.get(r.site_id) || 0) >= cap) continue;
      picked.push(r);
      taken.add(r.id);
      perSite.set(r.site_id, (perSite.get(r.site_id) || 0) + 1);
    }
  }
  return picked.sort(byTierThenMatch);
}

// Decodes a base64 screenshot (a data: URL works too) into a Buffer, at most
// IMAGE_UPLOAD.maxBytes. Throws TooLarge or BadRequest.
export function imageFromBase64(image) {
  if (typeof image !== "string") throw new BadRequest("image must be a base64 string.");
  const buf = Buffer.from(image.replace(/^data:[^,]*,/, ""), "base64");
  if (buf.length > IMAGE_UPLOAD.maxBytes) throw new TooLarge(`The image is over ${IMAGE_UPLOAD.maxBytes / 1024 / 1024} MB.`);
  if (!buf.length) throw new BadRequest("The image is empty or not base64.");
  return buf;
}

// An interactive query's embeddings (a cold model load included: the weights
// download to /tmp on a function's first call) stay well inside the MCP
// function's 60 s: a load that hangs answers "unavailable" instead of a timeout.
const QUERY_EMBED_MS = 12 * 1000;

// Runs `fn(signal)` (an embedding call) within QUERY_EMBED_MS; any failure but
// EmbeddingsDisabled becomes EmbeddingsUnavailable, logged as `name`.
export async function embedWithin(name, fn) {
  try {
    return await fn(AbortSignal.timeout(QUERY_EMBED_MS));
  } catch (err) {
    if (err instanceof EmbeddingsDisabled) throw err;
    console.error(`${name}: ${err.message}`);
    throw new EmbeddingsUnavailable(err);
  }
}

// The brief as a vector (null when `text` is false: no site has a text vector
// to compare it with), and the screenshot's when there is one (pgvector text).
async function embedQuery(brief, image, { text = true } = {}) {
  if (!text && !image) return { qvec: null, img: null };
  return embedWithin("find_designs", async (signal) => {
    const [t, img] = await Promise.all([
      text ? embedTexts([brief], { inputType: "search_query", signal }) : null,
      image ? embedImages([image], { signal }) : null,
    ]);
    return { qvec: t ? vectorText(t.vectors[0]) : null, img: img ? vectorText(img.vectors[0]) : null };
  });
}

// The raw cosine similarities behind a match: `text` (the brief vs the site's
// text), `visual` (the brief vs the item's own image, else its site's home
// page) and `look` (the screenshot vs the same image), each left out when
// there is no vector.
const pickSignals = (r) => Object.fromEntries(["text_sim", "visual_sim", "look_sim"]
  .map((k) => [k.replace("_sim", ""), r[k] ?? r.site?.[k]]).filter(([, v]) => v != null).map(([k, v]) => [k, round(v)]));

// Real public designs for a free-text brief: what the project is, who it is
// for, its brand and feel, and what is being built now. `kind` is screens
// (default: one page per site, a second only when too few sites match),
// sections, or sites. Filters (pattern, section, industry, theme, style,
// imagery, platform) narrow the results and are relaxed (imagery first, see MATCH_RELAX)
// when too few sites fit; `image` (a Buffer) adds the look of a screenshot of
// the caller's current UI. Ranked per MATCH_WEIGHTS and MATCH_ITEM_WEIGHTS.
// Returns { about, kind, filters, impliedFilters, rankedBy, relaxed?, note?, items, total }.
export async function agentMatch(origin, { brief, kind, image = null, limit, ...rest } = {}) {
  const text = typeof brief === "string" ? brief.trim() : "";
  if (!text) throw new BadRequest("Send a brief: a few sentences on what the project is, who it is for, its feel, and what you are building now.");
  if (text.length > MATCH_BRIEF_MAX) throw new BadRequest(`The brief is ${text.length} characters; send at most ${MATCH_BRIEF_MAX}.`);
  kind ||= "screens";
  if (!MATCH_KINDS.includes(kind)) throw new BadRequest(`kind must be one of ${MATCH_KINDS.join(", ")}.`);
  const filters = Object.fromEntries(MATCH_FILTERS.map((k) => [k, rest[k] == null ? "" : String(rest[k])]));
  checkFilters(filters, "GET /api/v1/filters");
  const n = Number.parseInt(limit, 10);
  const count = Number.isFinite(n) ? Math.min(Math.max(n, 1), MATCH_LIMIT.max) : MATCH_LIMIT.default;

  let webp = null;
  if (image) {
    webp = await normalizeUpload(image);
    if (!webp) throw new BadRequest("The image is not one Sqrap can read (PNG, JPEG, WebP, GIF, AVIF or TIFF).");
  }
  // While the sites' text vectors are being rebuilt for a new model (none of
  // TEXT_EMBED_MODEL yet), the brief is not embedded and the text signal drops out.
  const textReady = await hasSiteTextVectors(TEXT_EMBED_MODEL);
  const vectors = { ...(await embedQuery(text, webp, { text: textReady })), model: EMBED_MODEL, textModel: TEXT_EMBED_MODEL };
  const implied = impliedFilters(text);

  // Sites: strict matches first; then, while too few, the next filter is
  // dropped and more sites are added, each remembering what it misses.
  const enough = kind === "sites" ? count : Math.min(count, MATCH_MIN_SITES);
  const ranked = [];
  const relaxed = [];
  const active = { ...filters };
  for (;;) {
    const rows = await matchSiteSignals(active, { ...vectors, exclude: ranked.map((r) => r.id) });
    ranked.push(...rows.map((r) => ({ ...r, relaxed: [...relaxed], filters: { ...active } })));
    if (ranked.length >= enough) break;
    const drop = MATCH_RELAX.find((k) => active[k]);
    if (!drop) break;
    active[drop] = "";
    relaxed.push(drop);
  }
  // Scored together, so matches compare across tiers; but every site that fits
  // all the filters comes before one that needed a filter relaxed.
  const used = scoreSites(ranked);
  ranked.sort(byTierThenMatch);

  let items;
  let itemWeights = null;
  if (kind === "sites") items = await matchSiteItems(origin, ranked.slice(0, count), filters);
  else {
    const candidates = ranked.slice(0, MATCH_CANDIDATE_SITES);
    const siteMatch = new Map(candidates.map((r) => [r.id, r.match]));
    const siteRow = new Map(candidates.map((r) => [r.id, r]));
    const byTier = new Map();
    for (const r of candidates) {
      const key = JSON.stringify(r.filters);
      if (!byTier.has(key)) byTier.set(key, { filters: r.filters, relaxed: r.relaxed, ids: [] });
      byTier.get(key).ids.push(r.id);
    }
    const query = kind === "sections" ? matchSections : matchScreens;
    const rows = (await Promise.all([...byTier.values()].map(async (t) => (await query(t.ids, t.filters, vectors))
      .map((row) => ({ ...row, relaxed: t.relaxed, site: siteRow.get(row.site_id) }))))).flat();
    const fits = kind === "sections" ? (r) => implied.section?.includes(r.type) : (r) => implied.pattern?.includes(r.pattern);
    itemWeights = scoreItems(rows, siteMatch, fits);
    const picked = diversify(rows, count);
    items = kind === "sections" ? await matchSectionItems(origin, picked) : await matchScreenItems(origin, picked);
  }

  const notes = [];
  if (relaxed.length) notes.push(`Too few designs matched every filter, so ${relaxed.join(", ")} ${relaxed.length > 1 ? "were" : "was"} relaxed for the items marked \`relaxed\`.`);
  if (!textReady && ranked.length) {
    notes.push(`The sites' text vectors are being rebuilt, so the brief is not compared with them yet: these are ranked by the design judge's quality${used.includes("look") ? " and the screenshot's look" : " only"}.`);
  } else if (!used.includes("text") && !used.includes("visual") && ranked.length) {
    notes.push("No match vectors are ready yet, so these are ranked by the design judge's quality only.");
  } else if (used.includes("text") && ranked.some((r) => r.text_sim == null)) {
    notes.push("Some sites have no text vector yet (they are being embedded), so those rank lower on the text signal until they have one.");
  }
  return {
    about: MATCH_ABOUT,
    kind,
    filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
    impliedFilters: implied,
    rankedBy: `blend of ${used.map((k) => `${k} ${Math.round((MATCH_WEIGHTS[k] / used.reduce((a, x) => a + MATCH_WEIGHTS[x], 0)) * 100)}%`).join(", ") || "nothing"} per site` +
      (itemWeights ? `; each ${kind.slice(0, -1)}: site ${Math.round(itemWeights.site * 100)}%, its own image ${Math.round(itemWeights.image * 100)}%, named ${kind === "sections" ? "section type" : "page pattern"} ${Math.round(itemWeights.implied * 100)}%` : ""),
    ...(relaxed.length ? { relaxed } : {}),
    ...(notes.length ? { note: notes.join(" ") } : {}),
    items,
    total: items.length,
  };
}

const matchFields = (r) => ({
  match: round(r.match), signals: pickSignals(r), ...(r.relaxed?.length ? { relaxed: r.relaxed } : {}),
});

const bestImage = (x) => x.fullUrl || x.lgUrl || x.images?.agent[0]?.url || x.images?.sm || x.image || null;
const withLine = (x, name, pageUrl) => ({ ...x, line: forwardLine(name, pageUrl, bestImage(x)) });

async function matchScreenItems(origin, rows) {
  const ctx = await context(origin, rows, []);
  return rows.map((r) => {
    const x = { ...screenShape(r, ctx), style: r.site_style ?? [], industry: r.site_industry, ...matchFields(r) };
    return withLine(x, x.siteName, x.sourceUrl);
  });
}

async function matchSectionItems(origin, rows) {
  const ctx = await context(origin, [], rows);
  return rows.map((r) => {
    const x = {
      ...sectionShape(r, ctx), theme: r.screen_theme ?? null, palette: parseJson(r.screen_palette, []), tokens: tokensOf(r.screen_tokens),
      style: r.site_style ?? [], industry: r.site_industry, ...matchFields(r),
    };
    // A section's line links its own full-size crop.
    return withLine(x, x.siteName, x.sourceUrl);
  });
}

// Sites with the page that stands for each: a screen matching the filters it
// was picked with, else its cover.
async function matchSiteItems(origin, ranked, filters) {
  const rows = new Map((await sitesByIds(ranked.map((r) => r.id))).map((s) => [s.id, s]));
  const kept = ranked.filter((r) => rows.has(r.id));
  const platform = filters.platform || "desktop";
  const pages = await Promise.all(kept.map(async (r) => (await matchingScreen(r.id, r.filters))
    ?? (await coverScreen(r.id, platform, filters.pattern)) ?? (filters.platform ? null : await coverScreen(r.id, "mobile", filters.pattern))));
  const ctx = await context(origin, pages.filter(Boolean), []);
  return kept.map((r, i) => {
    const s = rows.get(r.id);
    const page = pages[i] && screenShape(pages[i], ctx);
    const site = siteShape(s);
    return {
      ...site,
      page: page && {
        screenId: page.id, pattern: page.pattern, path: page.path, platform: page.platform, sourceUrl: page.sourceUrl,
        theme: page.theme, color: page.color, palette: page.palette, tokens: page.tokens, imagery: page.imagery, heroImage: page.heroImage,
        layout: page.layout, image: page.images.agent[0]?.url || page.images.sm, fullUrl: page.fullUrl, lgUrl: page.lgUrl,
      },
      quality: s.quality ?? null,
      ...matchFields(r),
      line: forwardLine(site.name, page?.sourceUrl ?? site.sourceUrl, page && bestImage(page)),
    };
  });
}
