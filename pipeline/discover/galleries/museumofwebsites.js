// Museum of Websites (museumofwebsites.com), a gallery one designer (Jay
// Jarosz) curates for distinctive, well-executed visual design: about 1,760
// sites in late November 2026, most first shown in 2026, a few with 2024 and
// 2025 editions too. Personal sites and portfolios, SaaS, AI and developer
// tools, studios, tourism boards and attractions, news, nonprofits and crypto
// (PostHog, ElevenLabs, Drizzle, Cash App, Blue Origin, the London Eye),
// about half from the US. Its gallery page shows only the first dozen and
// loads the whole catalog from /website-gallery.json, A–Z with no dates; each
// record names the site's URL (with ?ref=museumofwebsites.com, which
// normalizing drops), country, categories and its /site/<slug>/<year> page,
// the sourceRef, so no page per site is fetched. The catalog is one request,
// so each run reads it from the start and skips sites already stored by
// domain or detail page. Sites tagged with a political category (parties,
// politicians, campaign groups and their data sites, about 190) are skipped,
// as the gallery itself hides them by default; so is an entry deep inside a
// larger site (apple.com/macos, an Atlantis resort page), since the home page
// Sqrap captures is not what was picked; language roots (/en/) are kept. The
// first category with an equivalent maps to an industry. It has no robots.txt
// (everything allowed). It keeps the normal quality bar.
import { knownDomains, knownSourceRefs } from "../../../lib/db.js";
import { allowedByRobots, fetchJson } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://museumofwebsites.com";
const CATALOG = `${BASE}/website-gallery.json`;
const OWN = /(^|\.)museumofwebsites\.com$/i;
const LANG_ROOT = /^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/?)?$/i;
const DETAIL = /^\/site\/[a-z0-9-]+\/\d{4}$/;
const POLITICAL = /^politic/;
const BATCH = 100;

export const name = "museumofwebsites";

// Category slug → lib/taxonomy.js INDUSTRIES, in priority order (a record's
// categories come unordered): the most specific industries first, the broad
// people, design and agency tags last. Corporate, events, data, science,
// government, history and the like say nothing about the industry.
const CATEGORY_INDUSTRY = [
  ["bitcoin-crypto", "Crypto"],
  ["ai", "AI"],
  ["developer-tools", "Developer tools"],
  ["saas", "SaaS"],
  ["productivity", "Productivity"],
  ["banking-payments", "Finance"],
  ["investing-markets", "Finance"],
  ["health-fitness", "Health"],
  ["online-learning", "Education"],
  ["academia", "Education"],
  ["marketplaces", "E-commerce"],
  ["fashion-jewelry", "Fashion"],
  ["food-drink", "Food & Drink"],
  ["travel-hospitality", "Travel"],
  ["tour-operators", "Travel"],
  ["tourism-boards", "Travel"],
  ["tourist-attractions", "Travel"],
  ["travel-bloggers", "Travel"],
  ["real-estate-architecture", "Architecture & Interior"],
  ["home-living", "Architecture & Interior"],
  ["cars-motorbikes", "Automotive"],
  ["music", "Music"],
  ["films-tv", "Entertainment"],
  ["games", "Entertainment"],
  ["youtubers", "Entertainment"],
  ["news-opinion", "Media & Publishing"],
  ["books-authors", "Media & Publishing"],
  ["charity-nonprofit", "Nonprofit"],
  ["social-platforms", "Community & Social"],
  ["clubs-societies", "Community & Social"],
  ["dating", "Community & Social"],
  ["agencies-studios", "Agency & Portfolio"],
  ["design", "Agency & Portfolio"],
  ["photography", "Agency & Portfolio"],
  ["tech-talent", "Agency & Portfolio"],
  ["people", "Agency & Portfolio"],
];

export function industry(categories) {
  const set = new Set(categories);
  return CATEGORY_INDUSTRY.find(([slug]) => set.has(slug))?.[1] ?? null;
}

// The catalog's country is an ISO 3166-1 alpha-2 code, except "UN" and "EU"
// for international bodies and "" when unknown.
const country = (code) => (/^[A-Z]{2}$/.test(code ?? "") && code !== "UN" && code !== "EU" ? code : null);

// True when the URL, without its ?ref=, is a host's home page or a language root.
export function isHomePage(u) {
  const params = new URLSearchParams(u.search);
  params.delete("ref");
  return LANG_ROOT.test(u.pathname) && ![...params].length;
}

// The catalog's records to candidates, one per site (its newest edition), in
// catalog order. Political, off-home-page and malformed records are dropped.
export function entries(catalog) {
  const bySite = new Map();
  for (const r of Array.isArray(catalog?.records) ? catalog.records : []) {
    if (typeof r?.externalUrl !== "string" || typeof r.detailUrl !== "string" || !DETAIL.test(r.detailUrl)) continue;
    const prev = bySite.get(r.siteSlug);
    if (!prev || String(r.editionYear) > String(prev.editionYear)) bySite.set(r.siteSlug, r);
  }
  const out = [];
  for (const r of bySite.values()) {
    const categories = Array.isArray(r.categories) ? r.categories : [];
    if (categories.some((c) => POLITICAL.test(c))) continue;
    let u;
    try {
      u = new URL(r.externalUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol) || OWN.test(u.hostname) || !isHomePage(u)) continue;
    out.push({
      url: u.href,
      name: r.title?.trim() || null,
      industryHint: industry(categories),
      countryHint: country(r.country),
      sourceRef: `${BASE}${r.detailUrl}`,
    });
  }
  return out;
}

export async function* listing({ limit }) {
  if (!(await allowedByRobots(CATALOG))) {
    console.warn(`[${name}] robots.txt disallows ${CATALOG}`);
    return;
  }
  const all = entries(await fetchJson(CATALOG));
  if (!all.length) {
    console.warn(`[${name}] no records in ${CATALOG}; its format may have changed`);
    return;
  }
  const domains = new Set();
  let yielded = 0;
  for (let i = 0; i < all.length && yielded < limit; i += BATCH) {
    const batch = all.slice(i, i + BATCH);
    const [knownDoms, knownRefs] = await Promise.all([
      knownDomains(batch.map((e) => candidateDomain(e.url)).filter(Boolean)),
      knownSourceRefs(batch.map((e) => e.sourceRef)),
    ]);
    for (const e of batch) {
      if (yielded >= limit) return;
      const domain = candidateDomain(e.url);
      if (!domain || domains.has(domain) || knownDoms.has(domain) || knownRefs.has(e.sourceRef)) continue;
      domains.add(domain);
      yielded++;
      yield e;
    }
  }
}
