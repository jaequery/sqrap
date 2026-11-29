// UI UX Showcase (uiuxshowcase.com), a design-resource library Prince Pal runs
// since July 2025, with three sections of hand-picked sites: about 276 studios and
// agencies (/agency/<slug>/: Porto Rocha, Upperquad, Office Commun, Adoratorio,
// Detroit, Konpo), about 295 designer and developer portfolios (/portfolio/<slug>/)
// and about 115 product and hardware brands (/industrial-design/<slug>/: 1X,
// Polaroid, Temporal Instruments, Trilo) in late November 2026,
// still growing by a few dozen a month. Its much larger /resources/ section (about
// 1,900 entries) is mostly tools, fonts, templates and AI products, and is not read.
// The WordPress post sitemaps (post-sitemap.xml, -2, -3) list every page with a
// lastmod; the three site sections are read newest first (sitemap order breaks
// ties), one page fetched per site not yet stored as a site's sourceRef. A page
// links the site from its "Explore Website" button (a.external-link), tagged
// ?utm_source=uiuxshowcase&utm_medium=referral or ?ref=uiuxshowcase.com, which is
// dropped; the curator's own credit and the hosting referral on every page are not
// that button and are passed over. Picks deep inside a larger site
// (cartier.com/en-fr/watchesandwonders) are skipped, language roots kept. Every
// page shows the same site-wide tag cloud, so tags hint nothing: agencies and
// portfolios are tagged Agency & Portfolio, product brands get no hint. Its
// selection is not stated beyond "curated" and it takes submissions, so it keeps
// the normal quality bar.
import * as cheerio from "cheerio";
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://uiuxshowcase.com";
const SITEMAPS = ["post-sitemap.xml", "post-sitemap2.xml", "post-sitemap3.xml"];
const PAGE = /^\/(agency|portfolio|industrial-design)\/[^/]+\/?$/;
const OWN = /(^|\.)uiuxshowcase\.com$/i;
// A site's home page, or a language root like /en/, /en-gb/ or /en_in.
const LANG_ROOT = /^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/?)?$/i;
const TRACKING = /^(utm_[a-z]+|ref)$/i;
const BATCH = 50;

export const name = "uiuxshowcase";

const INDUSTRY_BY_SECTION = { agency: "Agency & Portfolio", portfolio: "Agency & Portfolio" };

// Post sitemaps to { loc, lastmod, i } for the site sections; `offset` keeps the
// order across sitemaps for ties.
export function pages(xml, offset = 0) {
  const $ = cheerio.load(xml, { xml: true });
  return $("url")
    .map((i, el) => {
      const loc = $(el).children("loc").first().text().trim();
      const lastmod = Date.parse($(el).children("lastmod").first().text().trim()) || 0;
      return { loc, lastmod, i: offset + i };
    })
    .get()
    .filter(({ loc }) => {
      try {
        const u = new URL(loc);
        return OWN.test(u.hostname) && PAGE.test(u.pathname);
      } catch {
        return false;
      }
    });
}

export const newestFirst = (list) =>
  [...list].sort((a, b) => b.lastmod - a.lastmod || a.i - b.i).map(({ loc }) => loc);

// The section a page belongs to (agency, portfolio, industrial-design).
export function section(ref) {
  return new URL(ref).pathname.split("/")[1];
}

// The button's link without the gallery's tracking, in the query or (for hash
// routers, "#/?utm_source=...") in the fragment.
export function clean(href) {
  const u = new URL(href);
  for (const key of [...u.searchParams.keys()]) if (TRACKING.test(key)) u.searchParams.delete(key);
  const q = u.hash.indexOf("?");
  if (q !== -1) u.hash = u.hash.slice(0, q);
  if (u.hash === "#" || u.hash === "#/") u.hash = "";
  return u.href;
}

// A site page to { url, name }, or null without an "Explore Website" link.
export function entry(html) {
  const $ = cheerio.load(html);
  let url = null;
  $("a.external-link[href^='http']").each((_, a) => {
    if (url) return;
    try {
      const u = new URL($(a).attr("href").trim());
      if (!OWN.test(u.hostname)) url = clean(u.href);
    } catch {
      // not a URL
    }
  });
  if (!url) return null;
  const name = $("h1").first().text().trim() || null;
  return { url, name };
}

export async function* listing({ limit }) {
  const all = [];
  for (const file of SITEMAPS) {
    try {
      all.push(...pages(await fetchHtml(`${BASE}/${file}`), all.length));
    } catch (err) {
      // The third sitemap only exists while there are enough posts to fill it.
      console.warn(`[${name}] skipping ${file}: ${err.message}`);
    }
  }
  const refs = newestFirst(all);
  if (!refs.length) {
    console.warn(`[${name}] no site pages in the post sitemaps; their format may have changed`);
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
      yield { url: e.url, name: e.name, industryHint: INDUSTRY_BY_SECTION[section(ref)] ?? null, sourceRef: ref };
    }
  }
}
