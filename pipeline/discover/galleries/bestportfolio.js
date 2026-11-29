// BestPortfolio (bestportfolio.in), "Best UX & Product Designer Portfolios": about
// 290 portfolio sites of product, UX, UI and interaction designers in late November
// 2026 (designers at Uber, Microsoft, Atlassian and Swiggy, design directors and
// principals, students), most from India, the US and the UK, several added every
// day. Anyone may submit; an editor reviews every portfolio before it goes live
// ("Free to submit, reviewed by the editors before it goes live"), takes its
// screenshot, and marks it Verified; the editors also rank the month's ten best.
// The sitemap lists every /portfolio/<slug> page with a lastmod; they are read
// newest first (sitemap order breaks ties), one page fetched per portfolio not yet
// stored as a site's sourceRef. A page's JSON-LD ProfilePage names the person
// (mainEntity.name), the portfolio (mainEntity.url) and where they live
// (mainEntity.homeLocation, "Mumbai, India", whose last part is the country); a
// page without an earned VERIFIED badge in its Next.js flight data is still under
// review and is skipped. About half the portfolios sit on shared hosts
// (x.framer.website, y.vercel.app), which galleries may point to. Picks deep inside
// a larger site (a Notion or Behance page) are skipped, language roots kept. The
// /companies pages (about 690 employers) and the monthly Top 10 pages only regroup
// the same portfolios and are not read. Every site is tagged Agency & Portfolio.
// Nothing is turned away for its design ("Nothing has been rejected"), so it keeps
// the normal quality bar. robots.txt allows everything but /admin and /api.
import * as cheerio from "cheerio";
import { knownSourceRefs } from "../../../lib/db.js";
import { countryCode } from "../country.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://bestportfolio.in";
const PAGE = /^\/portfolio\/[a-z0-9-]+\/?$/;
// A site's home page, or one or two language segments like /en or /gb/en.
const LANG_ROOT = /^(?:\/[a-z]{2}(?:[-_][a-z]{2})?){0,2}\/?$/i;
const OWN = /(^|\.)bestportfolio\.in$/i;
const VERIFIED = /"type":"VERIFIED","tier":"[^"]*","state":"earned"/;
const BATCH = 50;

export const name = "bestportfolio";

// The sitemap to /portfolio/ page URLs, newest lastmod first (sitemap order breaks ties).
export function pages(xml) {
  const $ = cheerio.load(xml, { xml: true });
  const seen = new Set();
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
    .map(({ loc }) => loc.replace(/\/$/, ""))
    .filter((loc) => !seen.has(loc) && seen.add(loc));
}

// The page's Next.js flight data (self.__next_f.push([1, "..."]) chunks) as one string.
function flight(html) {
  let out = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      out += JSON.parse(m[1]);
    } catch {
      // not a string chunk
    }
  }
  return out;
}

// A portfolio page to { url, name, country }, or null when it is not yet verified
// or names no portfolio of its own.
export function entry(html) {
  if (!VERIFIED.test(flight(html))) return null;
  const $ = cheerio.load(html);
  let person = null;
  $("script[type='application/ld+json']").each((_, el) => {
    if (person) return;
    try {
      const graph = JSON.parse($(el).text())?.["@graph"];
      const page = Array.isArray(graph) ? graph.find((n) => n?.["@type"] === "ProfilePage") : null;
      if (page?.mainEntity?.url) person = page.mainEntity;
    } catch {
      // not JSON
    }
  });
  if (!person || typeof person.url !== "string") return null;
  let url;
  try {
    url = new URL(person.url.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || OWN.test(url.hostname)) return null;
  url.search = "";
  url.hash = "";
  const place = typeof person.homeLocation?.name === "string" ? person.homeLocation.name : "";
  return {
    url: url.href,
    name: typeof person.name === "string" ? person.name.trim() || null : null,
    country: countryCode(place.split(",").pop().trim()),
  };
}

export async function* listing({ limit }) {
  const refs = pages(await fetchHtml(`${BASE}/sitemap.xml`));
  if (!refs.length) {
    console.warn(`[${name}] no /portfolio/ pages in the sitemap; its format may have changed`);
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
      yield { url: e.url, name: e.name, industryHint: "Agency & Portfolio", countryHint: e.country, sourceRef: ref };
    }
  }
}
