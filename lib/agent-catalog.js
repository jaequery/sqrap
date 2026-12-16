// The keyless design catalog for agents: /designs.md (app/designs.md) lists the
// public sites with their labels, /designs/<id or domain>.md (app/designs/[ref])
// describes one. Plain markdown an LLM agent can read with a bare HTTP fetch,
// no API key and no JavaScript, so a user can point their agent at sqrap.com
// and let it pick a design. Server only.
//
// Same public data as the browse API (lib/queries.js): only public sites, and
// only `sm` thumbnails, never the `full` or `lg` shots: those links go only to
// keyed agent calls. The keyed MCP server and /api/v1 stay the richer path
// (agent image tiles, full-page and large image links of public, non-opted-out
// sites, similarity, briefs, find_designs matching a free-text brief).
import { BadRequest, agentSite, checkFilters, imageryOf, screenLayouts } from "./agent-api.js";
import { all } from "./db.js";
import { AGENT_CLAIM, FREE_CLAIM, FREE_DETAIL, REPO_URL } from "./claim.js";
import { libraryMeta, matchingScreen, publicSites, querySites } from "./queries.js";
import { acceleratorsOut } from "./taxonomy.js";
import { tokensLine, tokensOf } from "./tokens.js";

export const CATALOG_FILTERS = ["q", "industry", "style", "theme", "imagery", "pattern", "platform", "color", "country"];

// Text quoted from a captured site (name, tagline, description) on one line,
// without characters that would open markdown links, images or HTML.
const quote = (v, max = 240) => String(v ?? "").replace(/[\s]+/g, " ").replace(/[[\]<>`]/g, "").trim().slice(0, max);

const shotUrl = (origin, rel, version) =>
  rel ? `${origin}/shots/${rel}${version ? `?v=${encodeURIComponent(version)}` : ""}` : null;

const parsePalette = (text) => {
  try {
    const list = JSON.parse(text || "[]");
    return Array.isArray(list) ? list.filter((c) => typeof c === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
};

const siteUrl = (s) => s.url || `https://${s.domain}/`;
const designPath = (s) => `/designs/${s.domain}.md`;
// "YC W26 (https://www.ycombinator.com/companies/…); Speedrun SR007 (…)" from
// [{ label, url }] (acceleratorsOut), or null when there are none.
const acceleratorsLine = (list) => (list?.length ? list.map((a) => (a.url ? `${a.label} (${a.url})` : a.label)).join("; ") : null);
const list = (values) => (values?.length ? values.join(", ") : "—");
// "photography (also illustration)" from { primary, secondary } (imageryOf), or null.
const imageryText = (im) => (im ? `${im.primary}${im.secondary?.length ? ` (also ${im.secondary.join(", ")})` : ""}` : null);
// The `- Imagery:` and `- Hero:` lines of a labeled page, `where` naming it in the
// catalog ("(Home, desktop)"), [] before it is labeled.
const imageryLines = ({ imagery, heroImage }, where = "") => [
  imagery && `- Imagery${where}: ${imageryText(imagery)}`,
  imagery && heroImage && `- Hero${where}: ${quote(heroImage, 200)}`,
].filter(Boolean);
const PAGE_SIZE = 24;
const score = (q) => (q == null ? "not judged" : `${Math.round(Number(q) * 10) / 10}/10`);

// A page's layout (screenLayouts) as a numbered markdown list under `label`:
// one outline line per section, top to bottom, each with its small crop (keyless:
// never the full-size crop). Null for a page without sections.
const layoutList = (label, layout) => (layout?.length
  ? `- ${label}:\n${layout.map((x, i) => `  ${i + 1}. ${quote(x.line, 400)}${x.sm ? ` — section image: ${x.sm}` : ""}`).join("\n")}`
  : null);

// Captured page patterns per site: Map of site id → ["Home", "Pricing", …].
async function patternsOf(siteIds) {
  if (!siteIds.length) return new Map();
  const rows = await all(`
    SELECT p.site_id, array_agg(DISTINCT p.pattern) AS patterns FROM pages p
    WHERE p.site_id = ANY(@siteIds) AND p.pattern IS NOT NULL AND EXISTS (SELECT 1 FROM screens sc WHERE sc.page_id = p.id)
    GROUP BY p.site_id`, { siteIds });
  return new Map(rows.map((r) => [r.site_id, r.patterns]));
}

// The catalog entries (markdown) for raw site rows from querySites, numbered
// from `offset` + 1. With page-level filters the labels and thumbnail come from
// a page that matches them, not the site's cover (chosen by pattern only).
// `layout` adds that page's section-by-section outline (for /llms-full.txt).
async function siteEntries(origin, sites, filters, offset, { layout = false } = {}) {
  const patterns = await patternsOf(sites.map((s) => s.id));
  const pageFiltered = filters.theme || filters.color || filters.platform || filters.imagery;
  const covers = await Promise.all(sites.map(async (s) =>
    (pageFiltered && (await matchingScreen(s.id, filters))) || s.cover.desktop || s.cover.mobile));
  const layouts = layout ? await screenLayouts(origin, covers.filter(Boolean).map((r) => r.id)) : new Map();
  return sites.map((s, i) => {
    const cover = covers[i];
    const accelerators = acceleratorsLine(acceleratorsOut(s.accelerators));
    const lines = [
      s.tagline && `- Tagline: ${quote(s.tagline)}`,
      s.description && `- About: ${quote(s.description)}`,
      `- Industry: ${s.industry || "—"}`,
      `- Style: ${list(s.style)}`,
      cover && `- Theme: ${cover.theme || "—"}; dominant color: ${cover.hue_bucket || "—"}`,
      cover && `- Palette: ${list(parsePalette(cover.palette))}`,
      cover && tokensLine(tokensOf(cover.tokens)) && `- Tokens (${cover.pattern || "page"}, ${cover.platform}): ${tokensLine(tokensOf(cover.tokens))}`,
      ...(cover ? imageryLines(imageryOf(cover), ` (${cover.pattern || "page"})`) : []),
      `- Pages captured: ${list(patterns.get(s.id))}`,
      `- Design score: ${score(s.quality)}`,
      s.country && `- Country: ${s.country}`,
      accelerators && `- Accelerators: ${accelerators}`,
      `- Source: ${siteUrl(s)}`,
      `- Details: ${origin}${designPath(s)}`,
      cover?.sm_path && `- Thumbnail (${cover.pattern || "page"}, ${cover.platform}): ${shotUrl(origin, cover.sm_path, cover.captured_at)}`,
      cover && layoutList(`Layout (${cover.pattern || "page"}, ${cover.platform}), top to bottom`, layouts.get(cover.id)),
    ];
    return `### ${offset + i + 1}. ${quote(s.name || s.domain, 80)} (${s.domain})\n\n${lines.filter(Boolean).join("\n")}`;
  });
}

const howTo = (o) => `## How to pick a design for a project

1. Read the project brief and map it to the filters below: its industry, the visual style it wants, light or dark, and the page you are building (Home, Pricing, Sign up, Feed, Post, Profile, Submit, Leaderboard…).
2. Fetch this catalog with those filters, e.g. ${o}/designs.md?industry=SaaS&style=minimal&theme=dark&pattern=Pricing. Unknown values return 400 with the valid ones. Drop the narrowest filter if nothing matches.
3. Open the 2 or 3 most promising designs (${o}/designs/<domain>.md) and compare their palette, theme, imagery (photography, illustration, 3d, product-ui or type-only, and what the hero shows: use the same kind of visuals, not flat gradients, when you build), design tokens (fonts, type scale, spacing, radii, buttons), the layout of each page (one line per section, top to bottom: columns and what each holds, alignment, height, headline, CTAs, images, logo rows, cards) and the judge's scores against the brief. Look at the thumbnails and section images.
4. Pick one and say why. Name the source site and link it: every design belongs to the site it was captured from, and its images may not be used to train models (terms: ${o}/terms).

For a members-only daily link feed with upvotes, start with ${o}/designs.md?industry=Community%20%26%20Social&pattern=Feed. Feed means ranked or chronological member posts; Post means a member post/thread, not a site-authored Blog/Article. Profile is a user/maker page; Submit is a posting form; Leaderboard ranks people or items by score. For sections, search Feed list (including vote/rank controls) or Comments through MCP/REST. Zero counts mean nothing is captured with that label yet; do not invent references.

For more (full-page and large images, agent image tiles, sections by type, "more like this" by look, a one-call design brief), use the MCP server at ${o}/mcp or the REST API at ${o}/api/v1 with a free API key: see ${o}/agents. With a key you can skip the mapping above: send the project brief as free text to the MCP tool \`find_designs\` (or \`POST ${o}/api/v1/match\` with \`{"brief": "…"}\`) and get the best-matching pages, sections or sites ranked by meaning in one call.`;

function filterValues(meta) {
  const vals = (items) => items.map((i) => `${i.value} (${i.count})`).join(", ") || "—";
  return `## Filter values

Query parameters, with how many public sites or captured pages carry each value now:

- \`industry\` (sites): ${vals(meta.industries)}
- \`style\` (sites): ${vals(meta.styles)}
- \`country\` (ISO code; sites): ${vals(meta.countries)}
- \`theme\` (pages): ${vals(meta.themes)}
- \`imagery\` (pages; image treatment, primary or secondary): ${vals(meta.imagery)}
- \`pattern\` (pages): ${vals(meta.patterns)}
- Section types (MCP \`search_sections\` / REST \`/api/v1/sections?type=\`, not a catalog query parameter): ${vals(meta.sections)}
- \`platform\` (pages): ${vals(meta.platforms)}
- \`color\` (dominant color; pages): ${vals(meta.colors)}
- \`q\`: free text over site names, domains, taglines, page titles and section types
- \`page\`: 1-based page number`;
}

// The catalog page for `params` (URLSearchParams), 24 sites a page (querySites'
// page size). Throws BadRequest (lib/agent-api.js) for a filter value outside
// the taxonomy.
export async function catalogMarkdown(origin, params) {
  const filters = Object.fromEntries(CATALOG_FILTERS.map((k) => [k, params.get(k) || ""]));
  const meta = await libraryMeta();
  try {
    checkFilters(filters, "");
  } catch (err) {
    // checkFilters names a lister; here the valid values follow instead.
    if (err instanceof BadRequest) throw new BadRequest(`${err.message.replace(/\.\s.*$/s, ".")}\n\n${filterValues(meta)}`);
    throw err;
  }
  // A missing or malformed page number is page 1 (querySites would fall back to a cursor list).
  const num = Number(params.get("page"));
  const res = await querySites(filters, { page: Number.isInteger(num) && num >= 1 ? num : 1 }, { raw: true });
  const active = Object.entries(filters).filter(([, v]) => v);
  const query = (extra) => {
    const sp = new URLSearchParams([...active, ...Object.entries(extra)]);
    return `${origin}/designs.md?${sp}`;
  };

  const items = await siteEntries(origin, res.items, filters, (res.page - 1) * PAGE_SIZE);

  const showing = active.length ? `Filtered by ${active.map(([k, v]) => `${k}=${v}`).join(", ")}. ` : "";
  const nav = [
    res.page > 1 && `[Previous page](${query({ page: res.page - 1 })})`,
    res.page < res.pages && `[Next page](${query({ page: res.page + 1 })})`,
  ].filter(Boolean).join(" · ");

  return `# Sqrap design catalog

> ${FREE_CLAIM} ${FREE_DETAIL} Source (MIT): ${REPO_URL}
>
> ${AGENT_CLAIM} This catalog lists real, well-designed websites captured page by page, each labeled with its industry, visual style, theme, palette, imagery and hero, design tokens (fonts, type scale, spacing, radii, buttons), captured pages and a design score, so an agent can match a project to a design without an API key.

${showing}${res.total} design${res.total === 1 ? "" : "s"}, page ${res.page} of ${res.pages}.${nav ? ` ${nav}` : ""}

${howTo(origin)}

## Designs

${items.join("\n\n") || "No design matches these filters. Remove one and try again."}
${nav ? `\n${nav}\n` : ""}
${filterValues(meta)}
`;
}

// One public site by id or domain as markdown, or null when it is not public.
export async function designMarkdown(origin, ref) {
  const s = await agentSite(origin, ref);
  if (!s) return null;
  const judge = s.homePageJudge;
  // Desktop pages, or mobile ones for a site captured only on mobile.
  const desktop = s.screens.filter((r) => r.platform === "desktop");
  // The same page's other platform, for its tokens: mobile type and spacing differ.
  const other = (r) => s.screens.find((x) => x !== r && x.path === r.path && x.platform !== r.platform);
  const tokens = (r) => tokensLine(r?.tokens) && `- Tokens (${r.platform}): ${tokensLine(r.tokens)}`;
  const pages = (desktop.length ? desktop : s.screens).map((r) => `### ${r.pattern || "Page"} — ${r.path || "/"} (${r.platform})\n\n` + [
    r.title && `- Title: ${quote(r.title)}`,
    `- Source: ${r.sourceUrl}`,
    `- Theme: ${r.theme || "—"}; dominant color: ${r.color || "—"}`,
    `- Palette: ${list(r.palette.filter((c) => typeof c === "string"))}`,
    tokens(r),
    tokens(other(r)),
    ...imageryLines(r),
    r.images.sm && `- Thumbnail: ${r.images.sm}`,
    layoutList("Layout, top to bottom", r.layout) || `- Sections, top to bottom: ${list(r.sections.map((x) => x.type || "Other"))}`,
  ].filter(Boolean).join("\n"));

  return `# ${quote(s.name, 80)} (${s.domain}) — Sqrap design

> A real website captured by Sqrap. The design, name and logo belong to ${s.domain}: credit it and link ${s.sourceUrl} when you show or describe it, and do not train models on the images. ${AGENT_CLAIM}

- Source: ${s.sourceUrl}
${[
    s.tagline && `- Tagline: ${quote(s.tagline)}`,
    s.description && `- About: ${quote(s.description)}`,
    `- Industry: ${s.industry || "—"}`,
    `- Style: ${list(s.style)}`,
    s.country && `- Country: ${s.country}`,
    s.accelerators.length && `- Accelerators: ${acceleratorsLine(s.accelerators)}`,
    s.capturedAt && `- Captured: ${s.capturedAt}`,
    `- Browse it on Sqrap: ${origin}/#/app/${encodeURIComponent(s.id)}`,
  ].filter(Boolean).join("\n")}

## Design judge

${judge
    ? `${judge.scope}. Scores out of 10: ${Object.entries(judge.scores).map(([k, v]) => `${k} ${v ?? "—"}`).join(", ")}.${judge.reasons.length ? `\n\n${judge.reasons.map((r) => `- ${quote(r)}`).join("\n")}` : ""}`
    : "Not judged yet."}

## Pages

${pages.join("\n\n") || "No pages captured."}

More designs: ${origin}/designs.md${s.industry ? ` · same industry: ${origin}/designs.md?industry=${encodeURIComponent(s.industry)}` : ""}
`;
}

// Every public design in one markdown document, for /llms-full.txt: the guide,
// all catalog entries (no filters, every page of querySites in order) and the
// filter values, so an agent can take the whole library in one fetch.
export async function fullCatalogMarkdown(origin) {
  const meta = await libraryMeta();
  const filters = Object.fromEntries(CATALOG_FILTERS.map((k) => [k, ""]));
  const entries = [];
  let total = 0;
  for (let num = 1, pages = 1; num <= pages; num++) {
    const res = await querySites(filters, { page: num }, { raw: true });
    if (res.page !== num) break; // past the end, querySites returns the last page again
    pages = res.pages;
    total = res.total;
    entries.push(...(await siteEntries(origin, res.items, filters, (num - 1) * PAGE_SIZE, { layout: true })));
  }

  return `# Sqrap design catalog (all designs)

> ${FREE_CLAIM} ${FREE_DETAIL} Source (MIT): ${REPO_URL}
>
> ${AGENT_CLAIM} Every public design on one page: real, well-designed websites captured page by page, each labeled with its industry, visual style, theme, palette, imagery and hero, design tokens (fonts, type scale, spacing, radii, buttons), the section-by-section layout of its main page, captured pages and a design score. The same catalog is filterable at ${origin}/designs.md.

${total} design${total === 1 ? "" : "s"}.

${howTo(origin)}

## Designs

${entries.join("\n\n") || "No designs yet."}

${filterValues(meta)}
`;
}

// Public sites for the sitemap: domain, when it was last captured (its
// latest screen, else the site row) and whether it has a screen (pages), oldest-first ids for a stable order.
// Only public sites (publicSites: public status, no blocking opt-out).
export async function sitemapSites() {
  const params = {};
  return all(`
    SELECT s.domain, EXISTS (SELECT 1 FROM screens sc WHERE sc.site_id = s.id) AS pages, coalesce((SELECT max(sc.captured_at) FROM screens sc WHERE sc.site_id = s.id), s.captured_at) AS captured_at
    FROM sites s WHERE ${publicSites(params)} ORDER BY s.id`, params);
}
