// The MCP server at /mcp (app/mcp/route.js): seven read-only tools over the
// agent API's reads in lib/agent-api.js, charged against the same API key
// quota and counted in the same weekly usage ("mcp/<tool>"), and the
// pick_design prompt. Server only.
//
// Without a key (keyless tier) only ANON_TOOLS answer, charged against the
// caller address's small daily quota (chargeAnon) and counted as
// "mcp-anon/<tool>"; find_designs then takes a shorter brief and no screenshot.
//
// Tool results are compact JSON: the source domain and URL, the site name, the
// page pattern or section type, the palette and theme, and image URLs (agent
// tiles or `sm` thumbnails). A call with a key also gets `fullUrl` (the whole
// page, or a section's full-size crop) and `lgUrl` (the large first-screen
// shot), and each find_designs result a forwardable `line`; a keyless call
// never does. With `include_images` a few images are also inlined, 512px wide
// (always from the agent tiles or `sm`).
import sharp from "sharp";
import { z } from "zod";
import {
  BadRequest, BRIEF_LIMIT, IMAGE_UPLOAD, MATCH_BRIEF_MAX, MATCH_KINDS, MATCH_LIMIT, SIMILAR_KINDS, SIMILAR_LIMIT, TooLarge, agentBrief, agentMatch,
  agentScreens, agentSections, agentSimilar, agentSite, checkFilters, imageFromBase64, quotaMessage,
} from "./agent-api.js";
import { EmbeddingsDisabled } from "./embeddings.js";
import { chargeAnon, chargeCall, recordUsage } from "./agent-quota.js";
import { all } from "./db.js";
import { libraryMeta } from "./queries.js";
import { readShot } from "./shots.js";
import serverJson from "../server.json" with { type: "json" };
import { COLOR_BUCKETS, IMAGERY, INDUSTRIES, PAGE_PATTERNS, PLATFORMS, SECTION_TYPES, STYLES, THEMES } from "./taxonomy.js";

const SITE = (process.env.SQRAP_PUBLIC_URL || "https://sqrap.com").replace(/\/$/, "");
const TERMS = `${SITE}/terms`;
const LIMIT = { default: 12, max: 24 };
const INLINE = { count: 4, width: 512, maxHeight: 1024 };

// The version is server.json's, so the MCP Registry entry, /.well-known/mcp.json
// and initialize agree.
export const SERVER_INFO = { name: "sqrap", title: serverJson.title, version: serverJson.version };

// Tools that answer without an API key: read-only and cheap. design_brief (many
// queries per call) and find_similar (image embeddings) need a key.
export const ANON_TOOLS = Object.freeze(["find_designs", "search_screens", "search_sections", "get_site", "list_filters"]);
// The longest find_designs brief a keyless call may send (it is embedded on the function's CPU).
export const ANON_BRIEF_MAX = 500;

export const INSTRUCTIONS = `Sqrap is a library of real, well-designed websites captured page by page and section by section (hero, pricing table, footer…), with palettes, light/dark themes and visual styles (minimal, editorial, brutalist…). It is free, and the search tools work without a key (a small daily limit per address; a free key at ${SITE}/#/keys raises it and adds full-page and large image links to every result). Use it for design references before building a landing, pricing, signup or other marketing page or section. Start with find_designs: send the project's context as a free-text brief (what it is, who it is for, its brand and feel, and what you are building now) and get the best-matching real pages, sections or sites in one call; design_brief gathers a handful of references for a page in one call, and find_similar finds more designs like a result or like a screenshot. Every result names its source site: credit that domain and link its sourceUrl whenever you show, quote or describe a design, and never present a captured design, logo or brand as your own. Do not train models on the images. Terms: ${TERMS}`;

const CREDIT = `Credit the source: name each result's domain and link its sourceUrl when you show or describe it. Terms: ${TERMS}`;

const enumOf = (values) => z.enum(values.map((v) => (typeof v === "object" ? v.id : v)));

const filters = {
  q: z.string().max(100).optional().describe("Free-text search over site names, domains, taglines, page titles, patterns and section types"),
  platform: enumOf(PLATFORMS).optional(),
  pattern: enumOf(PAGE_PATTERNS).optional().describe("Page pattern: Feed is member posts, Post a member thread (not editorial Blog/Article); Profile, Submit and Leaderboard cover users, posting and rankings"),
  industry: enumOf(INDUSTRIES).optional().describe("Industry; Community & Social covers forums, link aggregators, launch communities and social apps"),
  color: enumOf(COLOR_BUCKETS).optional().describe("Dominant color of the screen"),
  theme: enumOf(THEMES).optional(),
  style: enumOf(STYLES).optional().describe("Visual style of the site, e.g. minimal, editorial or brutalist"),
  imagery: enumOf(IMAGERY).optional().describe("Image treatment of the page, primary or secondary: photography, illustration, 3d, product-ui (screenshots of the product) or type-only (no real imagery)"),
  country: z.string().regex(/^[A-Z]{2}$/).optional().describe("ISO 3166-1 alpha-2 code of the site's country, e.g. DE"),
};
const paging = {
  limit: z.number().int().min(1).max(LIMIT.max).optional().describe(`Results per page (default ${LIMIT.default})`),
  cursor: z.string().max(200).optional().describe("The `next` value of the previous page"),
  include_images: z.boolean().optional().describe(`Also inline up to ${INLINE.count} of the images, ${INLINE.width}px wide. Off by default; image URLs are always included.`),
};

/* ---------- Compact shapes ---------- */

const topImage = (images) => images.agent[0]?.url || images.sm || null;

// The full and large image links (and a match's `line`) of record `r`, for a
// call with a key only; nothing (so JSON leaves them out) for a keyless one.
const big = (r, keyed) => (keyed ? { fullUrl: r.fullUrl ?? undefined, lgUrl: r.lgUrl ?? undefined } : {});
const lineOf = (r, keyed) => (keyed && r.line ? { line: r.line } : {});
// A page's layout (lib/agent-api.js screenLayouts): one outline line per section,
// top to bottom, with its small crop; its full-size crop with a key only.
const layoutOut = (layout, keyed) => layout?.map((x) => ({
  sectionId: x.sectionId, type: x.type, line: x.line, image: x.sm, ...(keyed ? { fullUrl: x.fullUrl ?? undefined } : {}),
}));

function screenOut(r, keyed) {
  return {
    id: r.id, site: r.siteName, domain: r.domain, sourceUrl: r.sourceUrl, platform: r.platform, pattern: r.pattern,
    title: r.title || undefined, theme: r.theme, color: r.color, palette: r.palette, tokens: r.tokens ?? undefined,
    imagery: r.imagery ?? undefined, heroImage: r.heroImage ?? undefined,
    layout: layoutOut(r.layout, keyed),
    image: topImage(r.images), imageCount: r.images.agent.length || undefined, ...big(r, keyed),
    topOfPageOnly: r.topOfPageOnly, siteId: r.siteId,
  };
}

function sectionOut(r, screen, keyed) {
  return {
    id: r.id, site: r.siteName, domain: r.domain, sourceUrl: r.sourceUrl, type: r.type, platform: r.platform, pattern: r.pattern,
    position: r.position, theme: screen?.theme ?? null, palette: paletteOf(screen),
    layout: r.layout, outline: r.outline ?? undefined,
    image: topImage(r.images), ...big(r, keyed), topOfPageOnly: r.topOfPageOnly, siteId: r.siteId,
  };
}

const paletteOf = (screen) => {
  try {
    const list = JSON.parse(screen?.palette || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

// theme and palette of the screens the sections sit on: Map of screen id → row.
async function screenColors(ids) {
  if (!ids.length) return new Map();
  const rows = await all("SELECT id, theme, palette FROM screens WHERE id = ANY(@ids)", { ids });
  return new Map(rows.map((r) => [r.id, r]));
}

function siteOut(s, platform, keyed) {
  const screens = s.screens.filter((r) => !platform || r.platform === platform);
  return {
    site: s.name, domain: s.domain, sourceUrl: s.sourceUrl, tagline: s.tagline, industry: s.industry, country: s.country, style: s.style,
    accelerators: s.accelerators, ycBatch: s.ycBatch, ycUrl: s.ycUrl, capturedAt: s.capturedAt, homePageJudge: s.homePageJudge ?? undefined,
    screens: screens.map((r) => ({
      ...screenOut(r, keyed), site: undefined, domain: undefined, siteId: undefined, layout: undefined,
      images: r.images.agent.length ? r.images.agent.map((t) => t.url) : [r.images.sm].filter(Boolean),
      // Sections top to bottom: the page's section order, each with its outline line.
      sections: r.sections.map((x) => ({ id: x.id, type: x.type, layout: x.layout, image: topImage(x.images), ...big(x, keyed) })),
    })),
  };
}

const list = (res, items) => ({ total: res.total, next: res.next, credit: CREDIT, items });

/* ---------- Inline images ---------- */

// The shots path of an image URL from lib/agent-api.js ("<origin>/shots/<rel>?v=…").
const shotRel = (url) => {
  const m = /\/shots\/([^?#]+)/.exec(url || "");
  return m ? decodeURIComponent(m[1]) : null;
};

// Up to INLINE.count images for [{ url, label }], each a label and an image block,
// resized to INLINE.width wide. An image that cannot be read is skipped.
async function inlineImages(entries) {
  const out = [];
  let n = 0;
  for (const { url, label } of entries) {
    if (n >= INLINE.count) break;
    const rel = shotRel(url);
    const buf = rel && (await readShot(rel).catch(() => null));
    if (!buf) continue;
    try {
      const meta = await sharp(buf).metadata();
      const width = Math.min(INLINE.width, meta.width);
      const height = Math.round((meta.height * width) / meta.width);
      // Resized first, then cut to the top INLINE.maxHeight (sharp applies an
      // extract chained after resize to the resized image).
      let img = sharp(buf).resize({ width });
      if (height > INLINE.maxHeight) img = img.extract({ left: 0, top: 0, width, height: INLINE.maxHeight });
      const data = await img.webp({ quality: 70 }).toBuffer();
      out.push({ type: "text", text: label }, { type: "image", data: data.toString("base64"), mimeType: "image/webp" });
      n++;
    } catch (err) {
      console.error(`mcp: could not resize ${rel}: ${err.message}`);
    }
  }
  return out;
}

const imageLabel = (r, what) => `Image: ${what} from ${r.domain} (${r.sourceUrl})`;

/* ---------- Tools ---------- */

const errorResult = (text) => ({ isError: true, content: [{ type: "text", text }] });

// Runs tool `name` for the API key on the request: charges the daily quota
// (`calls` calls) first, then counts a successful call as weekly usage.
// `fn(origin, { keyed })` returns { data, images } or null for not found
// (`notFound` says so); `keyed` is whether the call carries a key, which
// alone gets full and large image links.
// Without a key (auth.anonIp) only ANON_TOOLS run, `anonCheck()` may refuse
// the keyless call first (returns a message), and the caller address's
// keyless quota is charged instead.
async function run(name, ctx, fn, { calls = 1, notFound = "Not found: no public site matches. Try search_screens with q.", anonCheck } = {}) {
  const auth = ctx.http?.authInfo?.extra;
  const origin = auth?.origin || SITE;
  const keys = `${origin}/#/keys`;
  let quota;
  if (auth?.keyId) {
    quota = await chargeCall(auth.keyId, { calls });
    if (!quota.ok) return errorResult(quotaMessage(quota.limit));
  } else if (auth && "anonIp" in auth) {
    if (!ANON_TOOLS.includes(name)) return errorResult(`${name} needs a Sqrap API key. Create a free key at ${keys} and send it as "Authorization: Bearer <key>". Without a key you can use ${ANON_TOOLS.join(", ")}.`);
    const refused = anonCheck?.();
    if (refused) return errorResult(`${refused} Create a free key at ${keys} for more.`);
    quota = await chargeAnon(auth.anonIp, { calls });
    if (!quota.ok) {
      if (quota.reason === "quota") return errorResult(`You have used the ${quota.limit} free keyless calls for today from this address (UTC). Create a free key at ${keys} for more.`);
      return errorResult(`Keyless calls are unavailable right now. Create a free key at ${keys} to keep going.`);
    }
  } else {
    return errorResult(`Send a Sqrap API key as "Authorization: Bearer <key>". Create a free key at ${keys}.`);
  }
  try {
    const out = await fn(origin, { keyed: !!auth.keyId });
    if (!out) return errorResult(notFound);
    await recordUsage(auth.keyId || null, auth.keyId ? `mcp/${name}` : `mcp-anon/${name}`);
    return { content: [{ type: "text", text: JSON.stringify(out.data) }, ...(out.images || [])] };
  } catch (err) {
    if (err instanceof BadRequest || err instanceof TooLarge) return errorResult(err.message);
    if (err instanceof EmbeddingsDisabled) return errorResult("Similarity search and brief matching are unavailable right now. Try again later.");
    console.error(err);
    return errorResult("Could not read the library. Try again later.");
  }
}

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

// Registers the tools on an McpServer (createMcpHandler's initializer).
export function registerTools(server) {
  server.registerTool("search_screens", {
    title: "Search page screenshots",
    description: `Find screenshots of whole pages of real websites (home, pricing, sign up, feed, post, profile, submit, leaderboard, …) by text and filters. Each result has the source domain and URL, the page pattern, theme, palette, design \`tokens\` (fonts, type scale, spacing, max-width, grid, radii, buttons, links; null until measured), the page's \`imagery\` (primary and secondary image treatment: photography, illustration, 3d, product-ui or type-only) and \`heroImage\` (what the top of the page shows, e.g. "dashboard screenshot on a tilted laptop"; both absent until labeled), the page's \`layout\` (one line per section, top to bottom, e.g. "hero: 2 columns, text left / image right, ~720px tall; headline, 2 CTAs", with the section's image; with a key also its full-size crop) and an image URL. ${CREDIT}`,
    inputSchema: z.object({ ...filters, section: enumOf(SECTION_TYPES).optional().describe("Only pages that have this section type"), ...paging }),
    annotations: readOnly,
  }, (args, ctx) => run("search_screens", ctx, async (origin, { keyed }) => {
    const { limit, cursor, include_images: inline, ...input } = args;
    checkFilters(input, "list_filters");
    const res = await agentScreens(origin, input, { limit: limit ?? LIMIT.default, cursor });
    return {
      data: list(res, res.items.map((r) => screenOut(r, keyed))),
      images: inline ? await inlineImages(res.items.map((r) => ({ url: topImage(r.images), label: imageLabel(r, `${r.pattern || "Page"} (${r.platform})`) }))) : [],
    };
  }));

  server.registerTool("search_sections", {
    title: "Search page sections",
    description: `Find single sections of real websites (hero, pricing table, FAQ, footer, Feed list including voting/ranking controls, Comments for replies, …) by type, text and filters. Each result has the source domain and URL, the section type, its position on the page, its \`layout\` line (columns and what each holds, alignment, height, headline/subcopy/CTAs/images/logo row/cards) and \`outline\` fields, the page’s theme and palette, and an image URL. ${CREDIT}`,
    inputSchema: z.object({ type: enumOf(SECTION_TYPES).optional().describe("Section type"), ...filters, ...paging }),
    annotations: readOnly,
  }, (args, ctx) => run("search_sections", ctx, async (origin, { keyed }) => {
    const { limit, cursor, include_images: inline, type, ...rest } = args;
    const input = { ...rest, section: type };
    checkFilters(input, "list_filters");
    const res = await agentSections(origin, input, { limit: limit ?? LIMIT.default, cursor });
    const colors = await screenColors([...new Set(res.items.map((r) => r.screenId))]);
    return {
      data: list(res, res.items.map((r) => sectionOut(r, colors.get(r.screenId), keyed))),
      images: inline ? await inlineImages(res.items.map((r) => ({ url: topImage(r.images), label: imageLabel(r, `${r.type} section`) }))) : [],
    };
  }));

  server.registerTool("get_site", {
    title: "Get one site",
    description: `One site by id or domain (e.g. "stripe.com"): its captured pages with theme, palette, design \`tokens\`, \`imagery\` and \`heroImage\` and image URLs, and each page's sections in order from top to bottom, each with a \`layout\` line (columns, alignment, height, main elements). ${CREDIT}`,
    inputSchema: z.object({
      site: z.string().min(1).max(300).describe("Site id or domain"),
      platform: enumOf(PLATFORMS).optional().describe("Only this platform's screens"),
      include_images: paging.include_images,
    }),
    annotations: readOnly,
  }, (args, ctx) => run("get_site", ctx, async (origin, { keyed }) => {
    const site = await agentSite(origin, args.site);
    if (!site) return null;
    const out = siteOut(site, args.platform, keyed);
    const screens = site.screens.filter((r) => !args.platform || r.platform === args.platform);
    return {
      data: { credit: CREDIT, ...out },
      images: args.include_images ? await inlineImages(screens.map((r) => ({ url: topImage(r.images), label: imageLabel(r, `${r.pattern || r.path} (${r.platform})`) }))) : [],
    };
  }));

  server.registerTool("find_similar", {
    title: "Find visually similar designs",
    description: `Needs a free Sqrap API key. "More like this": sections or page screenshots of other real websites that look like a Sqrap section or home-page screen (\`id\`, from search_sections, search_screens or get_site; only home-page screens are indexed), or like a screenshot you send (\`image\`, base64 PNG, JPEG or WebP, at most ${IMAGE_UPLOAD.maxBytes / 1024 / 1024} MB; it is used for this search only and never stored, and counts as ${IMAGE_UPLOAD.calls} calls). Most similar first, each with a similarity from 0 to 1. ${CREDIT}`,
    inputSchema: z.object({
      id: z.string().min(1).max(100).optional().describe("A section or screen id (the `id` of a search result)"),
      image: z.string().max(Math.ceil(IMAGE_UPLOAD.maxBytes / 3) * 4 + 100).optional().describe("A screenshot, base64 (a data: URL works too)"),
      kind: z.enum(SIMILAR_KINDS).optional().describe("Return sections or whole-page screens; default: the kind of `id`, else sections"),
      type: enumOf(SECTION_TYPES).optional().describe("Only sections of this type (with kind screens: pages that have one)"),
      platform: enumOf(PLATFORMS).optional(),
      limit: z.number().int().min(1).max(SIMILAR_LIMIT.max).optional().describe(`Results (default ${SIMILAR_LIMIT.default})`),
      include_images: paging.include_images,
    }),
    annotations: readOnly,
  }, (args, ctx) => (!args.id === !args.image ? errorResult("Pass either id or image.") : run("find_similar", ctx, async (origin, { keyed }) => {
    const { id, image, include_images: inline, ...opts } = args;
    let buf = null;
    if (image) {
      buf = Buffer.from(image.replace(/^data:[^,]*,/, ""), "base64");
      if (buf.length > IMAGE_UPLOAD.maxBytes) throw new TooLarge(`The image is over ${IMAGE_UPLOAD.maxBytes / 1024 / 1024} MB.`);
      if (!buf.length) throw new BadRequest("The image is empty or not base64.");
    }
    const res = await agentSimilar(origin, { ...opts, id, image: buf });
    if (!res) return null;
    const colors = res.kind === "sections" ? await screenColors([...new Set(res.items.map((r) => r.screenId))]) : null;
    const out = (r) => ({ ...(colors ? sectionOut(r, colors.get(r.screenId), keyed) : screenOut(r, keyed)), similarity: r.similarity });
    const what = (r) => (colors ? `${r.type} section` : `${r.pattern || "Page"} (${r.platform})`);
    return {
      data: { kind: res.kind, ...list(res, res.items.map(out)) },
      images: inline ? await inlineImages(res.items.map((r) => ({ url: topImage(r.images), label: imageLabel(r, what(r)) }))) : [],
    };
  }, { calls: args.image ? IMAGE_UPLOAD.calls : 1, notFound: "Not found: no public section or screen has that id. Take one from search_sections, search_screens or get_site." })));

  server.registerTool("find_designs", {
    title: "Find designs for a project brief",
    description: `Works without a key (brief at most ${ANON_BRIEF_MAX} characters, no image). Call this first, with the project's context, instead of browsing: real pages (default), sections or sites from Sqrap's library ranked by how well they match a free-text \`brief\` (what the project is, who it is for, its brand and feel, and what you are building now; at most ${MATCH_BRIEF_MAX} characters). Ranked by meaning (the brief's embedding against each site's text), with the design judge's quality breaking ties. Optional filters narrow the results (relaxed, with a note, when too few fit); an optional \`image\` (base64 screenshot of your current UI, at most ${IMAGE_UPLOAD.maxBytes / 1024 / 1024} MB, never stored, counts as ${IMAGE_UPLOAD.calls} calls) also ranks by look. Each result has the source domain and URL, a match score from 0 to 1, the page pattern or section type, theme, palette, design \`tokens\` of the page (fonts, h1/h2/h3/body sizes, spacing, max-width, grid, radii, button and link styles), the page's \`imagery\` and \`heroImage\` (match its kind of visuals: real photos, product screenshots, illustration, 3D, or none), the site's styles and an image URL; with a key also \`fullUrl\` (the whole page, or the section's full-size crop), \`lgUrl\` and a \`line\` ("<site name> — <page URL> — <full-page image URL>") to forward word for word to whoever designs from it; \`impliedFilters\` lists the filter values the brief names, for refining with the other tools. ${CREDIT}`,
    inputSchema: z.object({
      brief: z.string().min(1).max(MATCH_BRIEF_MAX).describe("The project and the task: what it is, audience, brand/feel, and what is being built now"),
      kind: z.enum(MATCH_KINDS).optional().describe("What to return: whole-page screens (default), sections, or sites"),
      pattern: filters.pattern,
      section: enumOf(SECTION_TYPES).optional().describe("Section type (with kind sections: the sections' own type; else pages that have one)"),
      industry: filters.industry,
      theme: filters.theme,
      style: filters.style,
      imagery: filters.imagery,
      platform: filters.platform,
      image: z.string().max(Math.ceil(IMAGE_UPLOAD.maxBytes / 3) * 4 + 100).optional().describe("A screenshot of your current UI, base64 (a data: URL works too)"),
      limit: z.number().int().min(1).max(MATCH_LIMIT.max).optional().describe(`Results (default ${MATCH_LIMIT.default})`),
      include_images: paging.include_images,
    }),
    annotations: readOnly,
  }, (args, ctx) => run("find_designs", ctx, async (origin, { keyed }) => {
    const { image, include_images: inline, ...input } = args;
    const res = await agentMatch(origin, { ...input, image: image ? imageFromBase64(image) : null });
    const extra = (r) => ({ match: r.match, signals: r.signals, style: r.style, industry: r.industry, relaxed: r.relaxed, ...lineOf(r, keyed) });
    let items;
    let pictures;
    if (res.kind === "sites") {
      items = res.items.map((s) => ({
        site: s.name, domain: s.domain, sourceUrl: s.sourceUrl, tagline: s.tagline, quality: s.quality, siteId: s.id,
        page: s.page && { ...s.page, fullUrl: undefined, lgUrl: undefined, ...big(s.page, keyed), layout: layoutOut(s.page.layout, keyed) }, ...extra(s),
      }));
      pictures = res.items.filter((s) => s.page).map((s) => ({ url: s.page.image, label: `Image: ${s.page.pattern || "Page"} (${s.page.platform}) from ${s.domain} (${s.page.sourceUrl})` }));
    } else if (res.kind === "sections") {
      items = res.items.map((r) => ({ ...sectionOut(r, { theme: r.theme, palette: JSON.stringify(r.palette) }, keyed), tokens: r.tokens ?? undefined, ...extra(r) }));
      pictures = res.items.map((r) => ({ url: topImage(r.images), label: imageLabel(r, `${r.type} section`) }));
    } else {
      items = res.items.map((r) => ({ ...screenOut(r, keyed), ...extra(r) }));
      pictures = res.items.map((r) => ({ url: topImage(r.images), label: imageLabel(r, `${r.pattern || "Page"} (${r.platform})`) }));
    }
    return {
      data: { credit: CREDIT, ...res, items },
      images: inline ? await inlineImages(pictures) : [],
    };
  }, {
    calls: args.image ? IMAGE_UPLOAD.calls : 1,
    anonCheck: () => (args.image ? "Matching a screenshot (`image`) needs a key."
      : args.brief.length > ANON_BRIEF_MAX ? `Without a key the brief is at most ${ANON_BRIEF_MAX} characters; this one has ${args.brief.length}.` : null),
  }));

  server.registerTool("design_brief", {
    title: "Design brief: references for a page",
    description: `Needs a free Sqrap API key. Before building a page: ${BRIEF_LIMIT.min} to ${BRIEF_LIMIT.max} real websites that fit the goal (page pattern, industry, theme, style, platform), most similar to \`reference\` first when given (a site domain or a search result's id), else the best-judged first. Each reference has its source domain and URL, the page's palette, design tokens, theme, section order and \`layout\` (one outline line per section, top to bottom, with each section's crops), the site's styles and the scores Sqrap's judge gave its home page, plus a summary across them. These are aggregated facts, not a critique; when too few sites fit, filters are relaxed (style first) and the result says which. To match a free-text description of the project instead of exact filters, use find_designs. ${CREDIT}`,
    inputSchema: z.object({
      pattern: filters.pattern,
      industry: filters.industry,
      theme: filters.theme,
      style: filters.style,
      platform: enumOf(PLATFORMS).optional().describe("Whose screens to describe (default desktop)"),
      reference: z.string().min(1).max(300).optional().describe("A site domain (e.g. linear.app) or the id of a site, section or screen to rank by visual similarity"),
      limit: z.number().int().min(BRIEF_LIMIT.min).max(BRIEF_LIMIT.max).optional().describe(`References (default ${BRIEF_LIMIT.default})`),
      include_images: paging.include_images,
    }),
    annotations: readOnly,
  }, (args, ctx) => run("design_brief", ctx, async (origin) => {
    const { include_images: inline, ...goal } = args;
    const brief = await agentBrief(origin, goal, { lister: "list_filters" });
    return {
      data: { credit: CREDIT, ...brief },
      images: inline
        ? await inlineImages(brief.references.filter((r) => r.page).map((r) => ({ url: r.page.image, label: `Image: ${r.page.pattern || "Page"} (${r.page.platform}) from ${r.domain} (${r.sourceUrl})` })))
        : [],
    };
  }));

  server.registerTool("list_filters", {
    title: "List filter values",
    description: "Every filter value the search tools take (platforms, page patterns, section types, industries, colors, themes, styles, imagery, countries) with how many public items carry it.",
    inputSchema: z.object({}),
    annotations: readOnly,
  }, (_args, ctx) => run("list_filters", ctx, async () => {
    const meta = await libraryMeta();
    const counts = (rows) => Object.fromEntries(rows.map((r) => [r.value, r.count]));
    return {
      data: {
        totals: meta.totals,
        platforms: counts(meta.platforms), patterns: counts(meta.patterns), sectionTypes: counts(meta.sections),
        industries: counts(meta.industries), colors: counts(meta.colors), themes: counts(meta.themes), styles: counts(meta.styles),
        imagery: counts(meta.imagery),
        countries: Object.fromEntries(meta.countries.map((c) => [c.value, { name: c.label, count: c.count }])),
      },
    };
  }));

  server.registerPrompt("pick_design", {
    title: "Pick a design for a project",
    description: "Find the real website design that best fits a project and build in its spirit, crediting the source site.",
    argsSchema: z.object({
      brief: z.string().min(1).max(MATCH_BRIEF_MAX).describe("The project and the task: what it is, who it is for, its brand and feel, and what you are building now"),
    }),
  }, ({ brief }) => ({
    messages: [{
      role: "user",
      content: {
        type: "text",
        text: `Pick a real design reference from Sqrap for this project before building anything:

${brief}

1. Call find_designs with this brief (shorten it to ${ANON_BRIEF_MAX} characters or less if you have no Sqrap API key). Add a pattern, section or theme filter if the task names one.
2. Pick the one or two results that fit best, and call get_site on their domain to see every captured page and its sections from top to bottom.
3. Explain why the pick fits (layout, section order, palette, theme, style), then build in that spirit (its \`layout\` lines give each section's columns and elements, and its \`tokens\` the type scale, spacing, radii and button styles to match, and its \`imagery\` and \`heroImage\` the kind of visuals to use: real photos or product screenshots where it has them, not flat gradients) without copying logos, brand names or text.
4. Credit the source: name the site's domain and link its sourceUrl whenever you show or describe the design. Terms: ${TERMS}`,
      },
    }],
  }));
}
