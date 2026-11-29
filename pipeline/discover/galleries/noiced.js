// Noiced (noiced.com), "Daily Web Design Inspiration": a gallery of hand-picked
// websites, about 104 in late November 2026, added in batches since December 2025
// (studios and agencies, designer portfolios, AI and SaaS products, museums,
// fashion and lifestyle brands, clinics: Lightspark, Neon, Dub, Cosmos, Studio
// Museum, SSENSE's xx.ssense.com, Museo Cappella Sansevero), many from France,
// Switzerland, Belgium and Australia.
// Its server-rendered listing (/, /page/2/, ...) shows 24 cards a page, newest
// first; each card links straight to the site ("website-link", named by its
// "Visit <name>" label) and to its /websites/<date>-<slug> page, which is kept as
// the source. The listing is followed by its "Next page" links; one detail page is
// fetched per site not yet stored as a site's sourceRef, for its tags
// (/tags/<slug>), which hint an industry. The sponsor strip links curation.systems
// pages, which are not sites and are not read. robots.txt allows everything. Its
// selection is not stated beyond "curated", so it keeps the normal quality bar.
import * as cheerio from "cheerio";
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://noiced.com";
const DETAIL = /^\/websites\/[a-z0-9-]+\/?$/;
const OWN = /(^|\.)noiced\.com$/i;
// The listing is about five pages; stop well past that if "Next page" ever loops.
const MAX_PAGES = 40;

export const name = "noiced";

// Tag slug → lib/taxonomy.js INDUSTRIES, first match in this order wins, so a
// studio's portfolio tag only counts when no industry tag does. Style tags
// (minimal, bold, typographic...) and broad ones (technology, creative, lifestyle,
// arts-culture, corporate-website) hint none.
const INDUSTRY_BY_TAG = [
  ["ai-data", "AI"],
  ["web3-blockchain", "Crypto"],
  ["business-finance", "Finance"],
  ["saas-web-app", "SaaS"],
  ["fashion-apparel", "Fashion"],
  ["ecommerce", "E-commerce"],
  ["retail-ecommerce", "E-commerce"],
  ["health-wellness", "Health"],
  ["education", "Education"],
  ["real-estate", "Real estate"],
  ["architecture-interiors", "Architecture & Interior"],
  ["media-content", "Media & Publishing"],
  ["blog-editorial", "Media & Publishing"],
  ["media-entertainment", "Entertainment"],
  ["nonprofit", "Nonprofit"],
  ["social-network-social-platform", "Community & Social"],
  ["portfolio", "Agency & Portfolio"],
  ["personal-website", "Agency & Portfolio"],
];

// A listing page to { cards, next }: cards are { url, name, ref } in page order,
// `next` the absolute URL of the following page or null on the last.
export function listingPage(html, pageUrl) {
  const $ = cheerio.load(html);
  const cards = [];
  $("a.website-link[href]").each((_, a) => {
    const url = $(a).attr("href").trim();
    const label = $(a).attr("aria-label") || "";
    const siteName = label.replace(/^Visit\s+/, "").replace(/\s*\(opens in a new tab\)\s*$/, "").trim() || null;
    // The card's detail link follows its site link.
    const detail = $(a).nextAll("a.details-link[href]").first().attr("href")
      ?? $(a).parent().find("a.details-link[href]").first().attr("href");
    if (!detail) return;
    let ref;
    try {
      const u = new URL(detail, pageUrl);
      if (!OWN.test(u.hostname) || !DETAIL.test(u.pathname)) return;
      ref = `${BASE}${u.pathname.replace(/\/$/, "")}`;
    } catch {
      return;
    }
    cards.push({ url, name: siteName, ref });
  });
  const nextHref = $("a[aria-label='Next page'][href]").first().attr("href");
  let next = null;
  if (nextHref) {
    try {
      next = new URL(nextHref, pageUrl).href;
    } catch {
      next = null;
    }
  }
  return { cards, next };
}

// A detail page to its tag slugs, in page order.
export function tags(html) {
  const $ = cheerio.load(html);
  return $("a[href^='/tags/']")
    .map((_, a) => $(a).attr("href").replace(/^\/tags\//, "").replace(/\/.*$/, ""))
    .get()
    .filter(Boolean);
}

export function industry(slugs) {
  for (const [tag, label] of INDUSTRY_BY_TAG) if (slugs.includes(tag)) return label;
  return null;
}

export async function* listing({ limit }) {
  const domains = new Set();
  const seenPages = new Set();
  let pageUrl = `${BASE}/`;
  let yielded = 0;
  let pagesRead = 0;
  while (pageUrl && yielded < limit && pagesRead < MAX_PAGES && !seenPages.has(pageUrl)) {
    seenPages.add(pageUrl);
    pagesRead++;
    const { cards, next } = listingPage(await fetchHtml(pageUrl), pageUrl);
    if (!cards.length) {
      if (pagesRead === 1) console.warn(`[${name}] no website cards on the listing; its format may have changed`);
      return;
    }
    const known = await knownSourceRefs(cards.map((c) => c.ref));
    for (const card of cards) {
      if (yielded >= limit) return;
      if (known.has(card.ref)) continue;
      let domain;
      try {
        const u = new URL(card.url);
        if (OWN.test(u.hostname) || !/^https?:$/.test(u.protocol)) continue;
        domain = candidateDomain(u.href);
      } catch {
        continue;
      }
      if (!domain || domains.has(domain)) continue;
      domains.add(domain);
      let industryHint = null;
      try {
        industryHint = industry(tags(await fetchHtml(card.ref)));
      } catch (err) {
        console.warn(`[${name}] ${card.ref}: ${err.message}`);
      }
      yielded++;
      yield { url: card.url, name: card.name, industryHint, sourceRef: card.ref };
    }
    pageUrl = next;
  }
}
