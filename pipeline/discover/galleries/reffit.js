// Reffit (reffit.cc, 레핏), a Korean archive of website references that its
// editors pick for designers and developers, each tagged by type, region,
// industry, mood and build tool: about 1,320 sites in late November 2026, all
// added since January 2026 (about 100 a month, 358 in October). Mostly Korean
// brand and corporate sites (Kia's talent lounge, Hyundai Transys, Lotte
// Members, Eastar Jet, Seoul Digital University, cosmetics and fashion brands,
// clinics, a kimbap franchise), plus studios and portfolios from abroad (Anekdote
// Studio, Company Policy, Goodside, kantorlab.de).
//
// The listing shows the newest 20 and loads more from Supabase in the browser
// (its `page` parameter is ignored), so the sitemap is read instead: it lists
// every /references/ref-<n> page newest first. One page is fetched per
// reference not yet stored as a site's sourceRef. Its "방문 ↗" button links the
// site (with its path, unlike the JSON-LD `isBasedOn`, which keeps only the
// origin), and its tags link /tag/<slug> with English slugs: the type
// (brand, public, portal, commerce, portfolio, magazine, saas, landing), the
// region (domestic, overseas) and an industry (fintech, healthcare,
// beauty-fashion...). A pick deep inside a larger site is skipped, since the home
// page Sqrap captures is not what was picked; a site's own subdomains
// (career.kia.com, 2026recruitment.hanmi.co.kr) and language roots (/ko, /en/)
// are kept, as Katapick does. robots.txt allows every crawler except on /admin.
// It keeps the normal quality bar.
import * as cheerio from "cheerio";
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://reffit.cc";
const REF = /^https:\/\/reffit\.cc\/references\/ref-\d+$/;
const OWN = /(^|\.)reffit\.cc$/i;
const LANG_ROOT = /^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/?)?$/i;
const BATCH = 50;

export const name = "reffit";

// Type tags that name an industry; brand, public (corporate and public
// bodies), portal, landing and saas do not (saas is 서비스·플랫폼, any service
// or platform: Eastar Jet's booking site has it).
const TYPE_INDUSTRY = {
  commerce: "E-commerce",
  portfolio: "Agency & Portfolio",
  magazine: "Media & Publishing",
};

// Industry tags → lib/taxonomy.js INDUSTRIES. telecom-it, manufacturing,
// energy-env, logistics, legal-consulting, kids, pet and sports have no
// equivalent.
const TAG_INDUSTRY = {
  "ai-tech": "AI",
  fintech: "Finance",
  healthcare: "Health",
  education: "Education",
  "beauty-fashion": "Fashion",
  fnb: "Food & Drink",
  travel: "Travel",
  realestate: "Real estate",
  "home-living": "Architecture & Interior",
  "media-content": "Media & Publishing",
  music: "Music",
  "game-ent": "Entertainment",
  "culture-art": "Entertainment",
  automotive: "Automotive",
  ngo: "Nonprofit",
  welfare: "Nonprofit",
  retail: "E-commerce",
};

// The sitemap to its /references/ref-<n> pages, in order, each once.
export function referencePages(xml) {
  const $ = cheerio.load(xml, { xml: true });
  return [...new Set($("url > loc").map((_, el) => $(el).text().trim()).get().filter((ref) => REF.test(ref)))];
}

// A reference page to { url, name, tags }, null without a site link. The tags
// come from the page's own classification (dl.detail-axes) when it has one, so
// the related references further down do not leak theirs in.
export function entry(html) {
  const $ = cheerio.load(html);
  const url = $("a.btn[href^='http']").filter((_, el) => /방문/.test($(el).text())).first().attr("href")
    ?? ldBasedOn($);
  if (!url) return null;
  const scope = $("dl.detail-axes").length ? $("dl.detail-axes") : $("main");
  const tags = new Set(scope.find("a[href^='/tag/']").map((_, el) => $(el).attr("href").slice(5)).get());
  // Some titles keep the "Website Inspiration: " their source gave them.
  const title = $("h1").first().text().trim() || $("title").text().split(/\s+[–|-]\s+/)[0].trim();
  const name = title.replace(/^Website Inspiration:\s*/i, "").trim() || null;
  return { url, name, tags };
}

function ldBasedOn($) {
  for (const el of $("script[type='application/ld+json']").toArray()) {
    try {
      const d = JSON.parse($(el).text());
      if (d?.["@type"] === "Article" && typeof d.isBasedOn === "string") return d.isBasedOn;
    } catch {}
  }
  return null;
}

export function industry(tags) {
  for (const [tag, label] of Object.entries(TYPE_INDUSTRY)) if (tags.has(tag)) return label;
  for (const [tag, label] of Object.entries(TAG_INDUSTRY)) if (tags.has(tag)) return label;
  return null;
}

// True when the pick is a host's home page (or a language root), the page Sqrap captures.
export const isHomePage = (u) => LANG_ROOT.test(u.pathname) && !u.search;

export async function* listing({ limit }) {
  const refs = referencePages(await fetchHtml(`${BASE}/sitemap.xml`));
  if (!refs.length) {
    console.warn(`[${name}] no /references/ pages in the sitemap; its format may have changed`);
    return;
  }
  const domains = new Set();
  let yielded = 0;
  for (let i = 0; i < refs.length && yielded < limit; i += BATCH) {
    const batch = refs.slice(i, i + BATCH);
    const known = await knownSourceRefs(batch);
    for (const sourceRef of batch) {
      if (yielded >= limit) return;
      if (known.has(sourceRef)) continue;
      const e = entry(await fetchHtml(sourceRef));
      if (!e) continue;
      let u;
      try {
        u = new URL(e.url.trim());
      } catch {
        continue;
      }
      if (!/^https?:$/.test(u.protocol) || OWN.test(u.hostname) || !isHomePage(u)) continue;
      const domain = candidateDomain(u.href);
      if (!domain || domains.has(domain)) continue;
      domains.add(domain);
      yielded++;
      yield {
        url: u.href,
        name: e.name,
        industryHint: industry(e.tags),
        countryHint: e.tags.has("domestic") ? "KR" : null,
        sourceRef,
      };
    }
  }
}
