// Inspo (inspomcp.dev), "Real websites worth studying": Together AI's open-source
// (MIT, github.com/Nutlope/inspo) archive of real production sites for coding
// agents, served to them over MCP, about 830 sites and 2,320 captured pages in
// late November 2026 (product and SaaS sites such as Linear, Raycast, Vercel and
// Sanity, developer tools, AI, fintech, studios and stores). Its maintainers
// propose each site by hand and look at the captures before it goes in; the bar
// is "does the site make the archive better for someone building a website?",
// which takes in big plain sites (amazon.com) as references, not design picks
// only, so it keeps the normal quality bar.
// The sitemap lists every /sites/<slug> page with a lastmod; they are read
// newest first (sitemap order breaks ties), one page fetched per site not yet
// stored as a site's sourceRef. A page links the site itself (the target=_blank
// link beside the site's name, "linear.app ↗"), names it in the <title> ("Linear
// - 7 pages - Inspo") and tags its industries (/screens?industry=saas), mapped to
// one of ours. Picks deep inside a larger site are skipped, language roots kept.
// The /screens archive and /collections only regroup the same sites and are not
// read. robots.txt disallows only /admin, /api/ and /extract.
import * as cheerio from "cheerio";
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { industryFromTags } from "../industry.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://inspomcp.dev";
const PAGE = /^\/sites\/[a-z0-9-]+\/?$/;
// A site's home page, or one or two language segments like /en or /gb/en.
const LANG_ROOT = /^(?:\/[a-z]{2}(?:[-_][a-z]{2})?){0,2}\/?$/i;
const OWN = /(^|\.)inspomcp\.dev$/i;
const BATCH = 50;

export const name = "inspo";

// The sitemap to /sites/ page URLs, newest lastmod first (sitemap order breaks ties).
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

// A /sites/<slug> page to { url, name, industry }, or null when it links no site.
export function entry(html, slug) {
  const $ = cheerio.load(html);
  let url = null;
  $("a[target='_blank'][href]").each((_, el) => {
    if (url) return;
    try {
      const u = new URL($(el).attr("href").trim());
      if (!/^https?:$/.test(u.protocol) || OWN.test(u.hostname)) return;
      // The site's own link reads as its host ("linear.app"); captures on Blob and
      // the GitHub repo link elsewhere on the page do not.
      const text = $(el).text().replace(/[↗\s]+/g, "").toLowerCase();
      if (text !== u.hostname.replace(/^www\./, "").toLowerCase() && text !== u.hostname.toLowerCase()) return;
      u.search = "";
      u.hash = "";
      url = u.href;
    } catch {
      // not a URL
    }
  });
  if (!url) return null;
  const tags = $("a[href^='/screens?industry=']")
    .map((_, el) => $(el).text().trim())
    .get()
    .filter(Boolean);
  return { url, name: siteName($("title").first().text(), slug), industry: industryFromTags(tags) };
}

// "<name> - 7 pages - Inspo" to the site's name. Names are either the site's own
// title ("Clay | Go to market with ...", cut at the separator) or made from the
// slug ("Farcaster Xyz" for farcaster-xyz), whose trailing TLD word is dropped.
export function siteName(title, slug) {
  let name = title.split(/\s+-\s+\d+\s+pages?\s+-\s+/i)[0].split(/\s+[|–—]\s+/)[0].trim();
  if (!name || /^inspo$/i.test(name)) return null;
  const words = name.split(/\s+/);
  const parts = (slug || "").split("-");
  if (words.length > 1 && parts.length > 1 && words.join("").toLowerCase() === parts.join("")) {
    name = words.slice(0, -1).join(" ");
  }
  return name || null;
}

export async function* listing({ limit }) {
  const refs = pages(await fetchHtml(`${BASE}/sitemap.xml`));
  if (!refs.length) {
    console.warn(`[${name}] no /sites/ pages in the sitemap; its format may have changed`);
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
      const e = entry(await fetchHtml(ref), ref.split("/").pop());
      if (!e || !LANG_ROOT.test(new URL(e.url).pathname)) continue;
      const domain = candidateDomain(e.url);
      if (!domain || domains.has(domain)) continue;
      domains.add(domain);
      yielded++;
      yield { url: e.url, name: e.name, industryHint: e.industry, sourceRef: ref };
    }
  }
}
