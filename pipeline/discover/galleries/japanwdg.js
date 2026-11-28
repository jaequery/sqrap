// Japan Web Design Gallery (japan.2-wg.com), a WordPress gallery of Japanese
// web design whose editor adds a handful of sites at a time with a one-line
// note: about 1,920 since the early 2010s, the newest from July 2026. Mostly
// corporate, shop, café and bakery, hotel, hospital, museum and transport sites
// (Enoden, Canelé-dō, Benzaiten). Each /page/<n>/ lists 16 sites newest first,
// about 120 pages deep; a page past the last one is a 404, which ends the
// listing. Every card links straight out to the site (its "visit" button), so
// no page per site is fetched; cards carry no permalink, so the listing page is
// the source. The genre (shop, portfolio, web magazine), else the first
// industry category with a Sqrap equivalent, is mapped to industry. Its
// WordPress API lists the posts but not the sites' addresses, so it is not
// read. robots.txt allows everything but /wp-admin/ (it once asked a
// 10-second crawl delay and no longer does).
import { paged } from "./paged.js";

const BASE = "https://japan.2-wg.com";

// /category/genre/<slug>/ → lib/taxonomy.js INDUSTRIES. Corporate, landing,
// event, campaign and portal pages say nothing about the industry.
const GENRE_INDUSTRY = {
  ec: "E-commerce",
  portfolio: "Agency & Portfolio",
  webmagazine: "Media & Publishing",
};

// /category/industry/<slug>/ → INDUSTRIES. Mixed or unmatched ones (IT,
// machinery, semiconductors, retail, household goods, temples) are unmapped.
const CATEGORY_INDUSTRY = {
  cafe: "Food & Drink",
  sweets: "Food & Drink",
  food: "Food & Drink",
  alcohol: "Food & Drink",
  hotel: "Travel",
  transportation: "Travel",
  realestate: "Real estate",
  construction: "Architecture & Interior",
  building: "Architecture & Interior",
  "commercial-building": "Architecture & Interior",
  fashion: "Fashion",
  jewelry: "Fashion",
  watch: "Fashion",
  music: "Music",
  book_publisher: "Media & Publishing",
  printing: "Media & Publishing",
  education: "Education",
  hospital: "Health",
  drug: "Health",
  care: "Health",
  bank: "Finance",
  car: "Automotive",
  amusementpark: "Entertainment",
  theater: "Entertainment",
  zoo: "Entertainment",
  creative: "Agency & Portfolio",
  administration: "Nonprofit",
};

export const name = "japanwdg";

const slugs = ($card, kind) =>
  $card.find(`.post-categories a[href*='/category/${kind}/']`).map((_, a) => {
    const m = /\/category\/[\w-]+\/([^/]+)\/?$/.exec(a.attribs.href ?? "");
    return m ? decodeURIComponent(m[1]) : null;
  }).get().filter(Boolean);

// The sites on one listing page, in the gallery's order.
export function cards($, pageUrl) {
  return $("#main .section").map((_, el) => {
    const $card = $(el);
    const url = $card.find("a.visithomepage[href^='http']").first().attr("href")?.trim();
    if (!url) return null;
    return {
      url,
      name: $card.find(".desc h2").first().text().trim() || null,
      industryHint:
        slugs($card, "genre").map((s) => GENRE_INDUSTRY[s]).find(Boolean) ||
        slugs($card, "industry").map((s) => CATEGORY_INDUSTRY[s]).find(Boolean) ||
        null,
      sourceRef: pageUrl,
    };
  }).get().filter(Boolean);
}

export async function* listing({ limit }) {
  try {
    yield* paged({
      name,
      limit,
      maxPages: 150,
      pageUrl: (n) => (n > 1 ? `${BASE}/page/${n}/` : `${BASE}/`),
      parse: cards,
    });
  } catch (err) {
    if (!/^HTTP 404 for .*\/page\/\d+\/$/.test(err.message)) throw err;
  }
}
