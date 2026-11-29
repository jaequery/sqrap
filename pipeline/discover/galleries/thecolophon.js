// The Colophon (thecolophon.com), "a collection of the most creative and visually
// impressive website designs from around the world", each "carefully selected by
// Ronalds Vilcins for its standout design": about 200 sites in late November 2026,
// most added from autumn 2025 to March 2026 (studios and production houses,
// designer portfolios, fashion and architecture, AI and SaaS products: NoGood,
// Cactus Digitale, Félix Péault), each tagged by category, style, font and build
// tool, with its studio credited.
// The sitemap lists every /websites/<slug>/ page; they are read newest lastmod first
// (sitemap order breaks ties; older entries carry no lastmod), one page fetched per
// site not yet stored as a site's sourceRef. A page links the site once, with the
// URL as its text and ?ref=thecolophon.com, which is dropped; the studio credit
// (also target=_blank, as a post__tag) is passed over. A pick deep inside a larger
// site (nextjs.org/conf, arc.net/search, three in late November 2026) is skipped,
// since the home page Sqrap captures is not what was picked; language roots (/en/)
// are kept, as Reffit does. Its /categories/<slug> tags
// hint an industry; the tag pages themselves, like /tags/, /fonts/ and
// /technologies/, are disallowed by robots.txt and never fetched. It keeps the
// normal quality bar.
import * as cheerio from "cheerio";
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://thecolophon.com";
const PAGE = /^\/websites\/[a-z0-9-]+\/?$/;
const OWN = /(^|\.)thecolophon\.com$/i;
// A site's home page or a language root (/en/); anything deeper is a page inside a
// larger site (nextjs.org/conf, arc.net/search) and is skipped.
const LANG_ROOT = /^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/?)?$/i;
const BATCH = 50;

export const name = "thecolophon";

// Category slug → lib/taxonomy.js INDUSTRIES, first match in this order wins, so a
// studio's agency or portfolio category only counts when no industry one does.
// Broad ones (corporate, culture, product, services, startup, tech, one-page,
// resources, tools, branding, art) hint none.
const INDUSTRY_BY_CATEGORY = [
  ["ai", "AI"],
  ["crypto", "Crypto"],
  ["finance", "Finance"],
  ["saas", "SaaS"],
  ["app", "SaaS"],
  ["fashion", "Fashion"],
  ["e-commerce", "E-commerce"],
  ["food-and-drink", "Food & Drink"],
  ["healthcare", "Health"],
  ["education", "Education"],
  ["travel", "Travel"],
  ["venues", "Travel"],
  ["architecture", "Architecture & Interior"],
  ["interior-design", "Architecture & Interior"],
  ["automotive-and-transport", "Automotive"],
  ["music-and-audio", "Music"],
  ["games", "Entertainment"],
  ["movies-and-tv", "Entertainment"],
  ["events", "Entertainment"],
  ["newspapers-and-magazines", "Media & Publishing"],
  ["blog", "Media & Publishing"],
  ["non-profit-and-charity", "Nonprofit"],
  ["agency", "Agency & Portfolio"],
  ["studio", "Agency & Portfolio"],
  ["production-studio", "Agency & Portfolio"],
  ["portfolio", "Agency & Portfolio"],
  ["personal", "Agency & Portfolio"],
  ["photography", "Agency & Portfolio"],
];

// The sitemap to /websites/ page URLs, newest lastmod first (sitemap order breaks ties).
export function pages(xml) {
  const $ = cheerio.load(xml, { xml: true });
  return $("url")
    .map((i, el) => {
      const loc = $(el).children("loc").first().text().trim();
      const lastmod = Date.parse($(el).children("lastmod").first().text().trim()) || 0;
      return { loc, lastmod, i };
    })
    .get()
    .filter(({ loc }) => {
      try {
        const u = new URL(loc);
        return OWN.test(u.hostname) && PAGE.test(u.pathname);
      } catch {
        return false;
      }
    })
    .sort((a, b) => b.lastmod - a.lastmod || a.i - b.i)
    .map(({ loc }) => loc);
}

// A site page to { url, name, categories }, or null without a site link.
export function entry(html) {
  const $ = cheerio.load(html);
  let url = null;
  $("a[target='_blank'][href^='http']").each((_, a) => {
    if (url || $(a).hasClass("post__tag")) return;
    try {
      const u = new URL($(a).attr("href").trim());
      if (OWN.test(u.hostname)) return;
      // The site link's text is its own address; social and credit links are not.
      const text = $(a).text().trim().replace(/\/$/, "");
      if (!text || !u.href.toLowerCase().includes(text.replace(/^https?:\/\//i, "").toLowerCase())) return;
      u.searchParams.delete("ref");
      url = u.href;
    } catch {
      // not a URL
    }
  });
  if (!url) return null;
  const name = $("h1").first().text().trim() || null;
  const categories = $("a.post__tag[href*='/categories/']")
    .map((_, a) => $(a).attr("href").replace(/^.*\/categories\//, "").replace(/\/.*$/, ""))
    .get();
  return { url, name, categories };
}

export function industry(categories) {
  for (const [slug, label] of INDUSTRY_BY_CATEGORY) if (categories.includes(slug)) return label;
  return null;
}

export async function* listing({ limit }) {
  const refs = pages(await fetchHtml(`${BASE}/sitemap.xml`));
  if (!refs.length) {
    console.warn(`[${name}] no /websites/ pages in the sitemap; its format may have changed`);
    return;
  }
  const domains = new Set();
  let yielded = 0;
  for (let i = 0; i < refs.length && yielded < limit; i += BATCH) {
    const batch = refs.slice(i, i + BATCH);
    const known = await knownSourceRefs(batch);
    for (const ref of batch) {
      if (yielded >= limit) return;
      if (known.has(ref)) continue;
      const e = entry(await fetchHtml(ref));
      if (!e || !LANG_ROOT.test(new URL(e.url).pathname)) continue;
      const domain = candidateDomain(e.url);
      if (!domain || domains.has(domain)) continue;
      domains.add(domain);
      yielded++;
      yield { url: e.url, name: e.name, industryHint: industry(e.categories), sourceRef: ref };
    }
  }
}
