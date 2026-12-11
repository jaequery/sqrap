// Data for the crawlable HTML pages: /sites (index), /sites/<domain>,
// /industries/<slug> and /patterns/<slug> (app/sites, app/industries,
// app/patterns). Server only, like lib/db.js.
//
// Same public data as the browse API (lib/queries.js): only public sites
// (publicSites: public status, no blocking opt-out), and only `sm` thumbnails,
// never the `full` or `lg` shots.
import { all, get, getSiteByDomain } from "./db.js";
import { coverScreen, libraryMeta, publicSites, querySite, screenOut, sectionOut, similarSites } from "./queries.js";
import { COLOR_BUCKETS, INDUSTRIES, PAGE_PATTERNS, SECTION_TYPES, STYLES } from "./taxonomy.js";

// "Food & Drink" -> "food-and-drink", "Sign up" -> "sign-up".
const slugOf = (v) => v.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// One page per industry, page pattern and section type, "Other" left out (it
// says nothing about a design). Page patterns and section types share
// /patterns/, so their slugs end in -page and -section ("Features" is both).
export const INDUSTRY_PAGES = Object.freeze(INDUSTRIES.filter((v) => v !== "Other").map((value) => Object.freeze({
  kind: "industry", value, slug: slugOf(value), path: `/industries/${slugOf(value)}`, title: `${value} website designs`,
})));
export const PATTERN_PAGES = Object.freeze([
  ...PAGE_PATTERNS.filter((v) => v !== "Other").map((value) => ({
    kind: "page", value, slug: `${slugOf(value)}-page`, title: `${value} page design examples`,
  })),
  ...SECTION_TYPES.filter((v) => v !== "Other").map((value) => ({
    kind: "section", value, slug: `${slugOf(value)}-section`, title: `${value} section design examples`,
  })),
].map((p) => Object.freeze({ ...p, path: `/patterns/${p.slug}` })));

export const industryPage = (slug) => INDUSTRY_PAGES.find((p) => p.slug === slug) || null;
export const patternPage = (slug) => PATTERN_PAGES.find((p) => p.slug === slug) || null;
export const industryPath = (value) => INDUSTRY_PAGES.find((p) => p.value === value)?.path || null;
export const pagePatternPath = (value) => PATTERN_PAGES.find((p) => p.kind === "page" && p.value === value)?.path || null;
export const sectionPath = (value) => PATTERN_PAGES.find((p) => p.kind === "section" && p.value === value)?.path || null;
export const sitePath = (domain) => `/sites/${encodeURIComponent(domain)}`;

export const styleLabel = (id) => STYLES.find((s) => s.id === id)?.label || id;
export const colorLabel = (id) => COLOR_BUCKETS.find((c) => c.id === id)?.label || id;

const parseJson = (text, fallback) => {
  try {
    return JSON.parse(text) ?? fallback;
  } catch {
    return fallback;
  }
};
const palette = (text) => {
  const list = parseJson(text || "[]", []);
  return Array.isArray(list) ? list.filter((c) => typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c)).slice(0, 8) : [];
};
const score = (q) => (q == null ? null : Math.round(Number(q) * 10) / 10);

// Site row -> the fields every card and page shows.
function siteCard(s) {
  return {
    id: s.id, domain: s.domain, name: s.name || s.domain, sourceUrl: s.url || `https://${s.domain}/`,
    tagline: s.tagline || null, industry: s.industry || null, style: s.style ?? [], score: score(s.quality),
  };
}

// A site's cover (raw screen row from coverScreen) -> { sm, theme, color, pattern, platform }.
const coverOf = (r) => (r ? { sm: screenOut(r).sm, theme: r.theme, color: r.hue_bucket, pattern: r.pattern, platform: r.platform } : null);

async function withCovers(rows) {
  return Promise.all(rows.map(async (s) => {
    const cover = (await coverScreen(s.id, "desktop")) || (await coverScreen(s.id, "mobile"));
    return { ...siteCard(s), cover: coverOf(cover) };
  }));
}

/* ---------- /sites/<domain> ---------- */

// One public site for its page, by domain (or id, for old links). Null when no
// public site matches. `canonical` is the site's stored domain: the page
// redirects there when `ref` differs (an id, "www.", upper case).
export async function sitePageData(ref) {
  const raw = String(ref || "").trim();
  if (!raw || raw.length > 300) return null;
  const id = raw.includes(".") ? (await getSiteByDomain(raw))?.id : raw;
  const data = id && (await querySite(id, { raw: true }));
  if (!data) return null;
  const { site, pages, screens, sections } = data;

  const sectionsOf = new Map();
  for (const x of sections) {
    if (!sectionsOf.has(x.screen_id)) sectionsOf.set(x.screen_id, []);
    sectionsOf.get(x.screen_id).push(x);
  }
  // Each captured page with its screens (desktop first) and the sections of its
  // main screen, top to bottom (querySite orders them by y).
  const outPages = pages.map((p) => {
    const own = screens.filter((sc) => sc.page_id === p.id).sort((a, b) => (a.platform === "desktop" ? -1 : 1) - (b.platform === "desktop" ? -1 : 1));
    if (!own.length) return null;
    const main = own[0];
    return {
      id: p.id, path: p.path || "/", pattern: p.pattern, title: p.title,
      sourceUrl: p.url || `https://${site.domain}${p.path || "/"}`,
      theme: main.theme, color: main.hue_bucket, palette: palette(main.palette), platform: main.platform,
      screens: own.map((sc) => ({ id: sc.id, platform: sc.platform, sm: screenOut(sc).sm, theme: sc.theme, width: sc.width, height: sc.height })),
      sections: (sectionsOf.get(main.id) || []).map((x) => ({ id: x.id, type: x.type || "Other", sm: sectionOut(x).sm })),
    };
  }).filter(Boolean);

  const notes = parseJson(site.quality_notes, {});
  const home = outPages[0];
  let similar = [];
  try {
    similar = (await similarSites(site.id, 8) || []).map((s) => {
      const c = s.cover.desktop || s.cover.mobile;
      return { ...siteCard(s), cover: c ? { sm: c.sm, theme: c.theme, pattern: c.pattern, platform: c.platform } : null };
    });
  } catch (err) {
    console.error(`similar sites of ${site.domain}: ${err.message}`);
  }
  return {
    ...siteCard(site),
    canonical: site.domain,
    description: site.description || null,
    country: site.country || null,
    capturedAt: site.captured_at,
    theme: home?.theme || null,
    color: home?.color || null,
    palette: home?.palette.length ? home.palette : palette(site.palette),
    reasons: (Array.isArray(notes.reasons) ? notes.reasons.filter((r) => typeof r === "string") : []).slice(0, 3),
    pages: outPages,
    similar,
  };
}

/* ---------- /industries/<slug>, /patterns/<slug> ---------- */

export const EXAMPLES = 24;

// The best-scoring public sites in `industry` with a cover each, and how many there are.
export async function industryExamples(industry, limit = EXAMPLES) {
  const params = { industry, limit };
  const where = `s.industry = @industry AND ${publicSites(params)} AND EXISTS (SELECT 1 FROM screens sc WHERE sc.site_id = s.id)`;
  const [rows, count] = await Promise.all([
    all(`SELECT s.* FROM sites s WHERE ${where} ORDER BY s.quality DESC NULLS LAST, s.id LIMIT @limit`, params),
    get(`SELECT COUNT(*) AS n FROM sites s WHERE ${where}`, params),
  ]);
  return { total: count.n, items: await withCovers(rows) };
}

// The best-scoring public sites with a page of `pattern`, one page each
// (desktop first), and how many sites have one.
export async function pagePatternExamples(pattern, limit = EXAMPLES) {
  const params = { pattern, limit };
  const where = `p.pattern = @pattern AND ${publicSites(params)}`;
  const [rows, count] = await Promise.all([
    all(`
      SELECT * FROM (
        SELECT DISTINCT ON (s.id) sc.*, p.pattern, p.path, p.url AS page_url, p.title AS page_title,
          s.domain, s.name AS site_name, s.url AS site_url, s.tagline, s.industry, s.style, s.quality
        FROM screens sc JOIN sites s ON s.id = sc.site_id JOIN pages p ON p.id = sc.page_id
        WHERE ${where}
        ORDER BY s.id, (sc.platform = 'desktop') DESC, p.path
      ) t ORDER BY quality DESC NULLS LAST, site_id LIMIT @limit`, params),
    get(`SELECT COUNT(DISTINCT s.id) AS n FROM screens sc JOIN sites s ON s.id = sc.site_id JOIN pages p ON p.id = sc.page_id WHERE ${where}`, params),
  ]);
  return {
    total: count.n,
    items: rows.map((r) => ({
      ...siteCard({ ...r, id: r.site_id, name: r.site_name, url: r.site_url }),
      cover: { sm: screenOut(r).sm, theme: r.theme, color: r.hue_bucket, pattern: r.pattern, platform: r.platform },
      path: r.path || "/", title: r.page_title,
    })),
  };
}

// The best-scoring public sites with a section of `type`, one section each
// (desktop and highest on the page first), and how many sites have one.
export async function sectionExamples(type, limit = EXAMPLES) {
  const params = { type, limit };
  const where = `x.type = @type AND ${publicSites(params)}`;
  const [rows, count] = await Promise.all([
    all(`
      SELECT * FROM (
        SELECT DISTINCT ON (s.id) x.*, sc.platform, sc.theme, p.pattern, p.path,
          s.domain, s.name AS site_name, s.url AS site_url, s.tagline, s.industry, s.style, s.quality
        FROM sections x JOIN screens sc ON sc.id = x.screen_id JOIN sites s ON s.id = x.site_id LEFT JOIN pages p ON p.id = sc.page_id
        WHERE ${where}
        ORDER BY s.id, (sc.platform = 'desktop') DESC, (p.path = '/') DESC NULLS LAST, x.y
      ) t ORDER BY quality DESC NULLS LAST, site_id LIMIT @limit`, params),
    get(`SELECT COUNT(DISTINCT s.id) AS n FROM sections x JOIN sites s ON s.id = x.site_id WHERE ${where}`, params),
  ]);
  return {
    total: count.n,
    items: rows.map((r) => ({
      ...siteCard({ ...r, id: r.site_id, name: r.site_name, url: r.site_url }),
      cover: { sm: sectionOut(r).sm, theme: r.theme, pattern: r.pattern, platform: r.platform, section: r.type },
      path: r.path || "/",
    })),
  };
}

/* ---------- /sites and the sitemap ---------- */

// Every public site with a capture, by name: what /sites lists.
export function siteIndex() {
  const params = {};
  return all(`
    SELECT s.domain, coalesce(nullif(s.name, ''), s.domain) AS name, s.industry FROM sites s
    WHERE ${publicSites(params)} AND EXISTS (SELECT 1 FROM screens sc WHERE sc.site_id = s.id)
    ORDER BY lower(coalesce(nullif(s.name, ''), s.domain)), s.domain`, params);
}

// The industry and pattern pages with how many public sites or items each has
// (libraryMeta's counts): { industries: [{ ...page, count }], patterns: [...] }.
export async function topicCounts() {
  const meta = await libraryMeta();
  const countOf = (list, value) => list.find((i) => i.value === value)?.count || 0;
  return {
    industries: INDUSTRY_PAGES.map((p) => ({ ...p, count: countOf(meta.industries, p.value) })),
    patterns: PATTERN_PAGES.map((p) => ({ ...p, count: countOf(p.kind === "page" ? meta.patterns : meta.sections, p.value) })),
  };
}
