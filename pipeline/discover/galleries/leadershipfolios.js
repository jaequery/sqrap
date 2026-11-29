// Leadership Folios (leadershipfolios.com), "Design Leadership Portfolio Examples,
// Annotated": about 34 portfolio sites of design managers, directors, VPs,
// principal designers and founders in late November 2026 (Julie Zhuo, Cap Watkins,
// Tobias van Schneider, Dan Mall, Emily Campbell, Joel Califa), which Ben Roach
// picks and annotates for how they present leadership work, most added from
// October 2026 on.
// The sitemap lists every /p/<slug> page with a lastmod; they are read newest first
// (sitemap order breaks ties), one page fetched per site not yet stored as a site's
// sourceRef. A page links the portfolio from its "Visit portfolio →" button (and its
// screenshot); the curator's own credit and LinkedIn link, on every page, are passed
// over. The role pages (/design-manager-portfolios and the like) only regroup the
// same portfolios and are not read. Every site is tagged Agency & Portfolio. The
// picks are chosen for how they tell a leadership story rather than for their visual
// design, so it keeps the normal quality bar.
import * as cheerio from "cheerio";
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://www.leadershipfolios.com";
const PAGE = /^\/p\/[a-z0-9-]+\/?$/;
const OWN = /(^|\.)leadershipfolios\.com$/i;
const BATCH = 50;

export const name = "leadershipfolios";

// The sitemap to /p/ page URLs, newest lastmod first (sitemap order breaks ties).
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

// A portfolio page to { url, name }, or null without a "Visit portfolio" link.
export function entry(html) {
  const $ = cheerio.load(html);
  let url = null;
  $("a[href^='http']").each((_, a) => {
    if (url || !/visit portfolio/i.test($(a).text())) return;
    try {
      const u = new URL($(a).attr("href").trim());
      if (!OWN.test(u.hostname)) url = u.href;
    } catch {
      // not a URL
    }
  });
  if (!url) return null;
  const name = $("h1").first().text().trim() || null;
  return { url, name };
}

export async function* listing({ limit }) {
  const refs = pages(await fetchHtml(`${BASE}/sitemap.xml`));
  if (!refs.length) {
    console.warn(`[${name}] no /p/ pages in the sitemap; its format may have changed`);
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
      if (!e) continue;
      const domain = candidateDomain(e.url);
      if (!domain || domains.has(domain)) continue;
      domains.add(domain);
      yielded++;
      yield { url: e.url, name: e.name, industryHint: "Agency & Portfolio", sourceRef: ref };
    }
  }
}
