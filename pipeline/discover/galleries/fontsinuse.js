// Fonts In Use (fontsinuse.com), "Type at work in the real world": the searchable
// archive of typographic design Stephen Coles, Sam Berlow and Nick Sherman have kept
// since 2010, contributed by its community and edited by its staff. Its Web format
// (/in/2/formats/3/web) holds about 6,000 uses in late November 2026; its editors
// mark about 1,000 of them Staff Picks (theatres, festivals, museums, schools,
// studios, magazines, restaurants and shops such as Scapino Ballet Rotterdam, Visions
// du Réel, London Film School and Kunsthal Mechelen). Only the Staff Picks are read:
// an editor picked each for its design, so it is a curated source, while the full Web
// list takes any moderated submission, 404 pages and campaign pages included.
// The Staff Picks pages (?filters=staff-picks-only&page=<n>, about 60 a page) run
// newest first; one /uses/<id>/<slug> page is fetched per use not yet stored as a
// site's sourceRef. A use documents a design project, often an identity whose
// website is one part, and its caption sources are sometimes the agency's case study
// or an Instagram account, so the site is the outside link (description first, then
// caption sources) whose domain matches the use's name, else a home page linked both
// in the description and as a caption source; a use with neither is skipped, as are
// picks deep inside a larger site (language roots kept). Topics are mapped to
// industry where one fits. robots.txt asks every crawler for a Crawl-delay of 10
// seconds, which the shared fetcher does not read, so this adapter spaces its own
// requests 10 seconds apart (and it disallows only /search, which is not read).
import * as cheerio from "cheerio";
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { BLOCKLIST, candidateDomain } from "../normalize.js";

const BASE = "https://fontsinuse.com";
const LIST = `${BASE}/in/2/formats/3/web?filters=staff-picks-only`;
const USE = /^\/uses\/\d+\/[a-z0-9-]+\/?$/i;
// A site's home page, or one or two language segments like /en or /gb/en.
const LANG_ROOT = /^(?:\/[a-z]{2}(?:[-_][a-z]{2})?){0,2}\/?$/i;
const OWN = /(^|\.)fontsinuse\.com$/i;
// Reference links a description carries besides the gallery and social sites in BLOCKLIST.
const REFERENCE = new Set(["archive.org", "creativecommons.org", "vimeo.com", "are.na", "typo.social", "bsky.app", "threads.net", "google.com", "apple.com", "spotify.com"]);
const CRAWL_DELAY_MS = 10000;
const MAX_PAGES = 20;

// Words in a use's name that say what was made, not whose it is.
const GENERIC = new Set([
  "website", "websites", "site", "identity", "branding", "brand", "rebrand", "rebranding",
  "design", "redesign", "studio", "report", "campaign", "season", "edition", "festival",
  "typography", "with", "from", "and", "the", "for", "web", "page", "pages", "online",
]);

const INDUSTRY = {
  "food-beverage": "Food & Drink",
  "fashion-apparel": "Fashion",
  music: "Music",
  architecture: "Architecture & Interior",
  "home-interior": "Architecture & Interior",
  travel: "Travel",
  "education-academia": "Education",
  "health-fitness": "Health",
  "business-and-finance": "Finance",
  "retail-shopping": "E-commerce",
  automotive: "Automotive",
  activism: "Nonprofit",
  news: "Media & Publishing",
  literature: "Media & Publishing",
  "film-and-television": "Entertainment",
  "performing-arts": "Entertainment",
  entertainment: "Entertainment",
  event: "Entertainment",
  "graphic-design": "Agency & Portfolio",
};

export const name = "fontsinuse";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastFetch = 0;

// fetchHtml, at most one request to fontsinuse.com every CRAWL_DELAY_MS (its robots.txt).
async function politeFetch(url) {
  const wait = lastFetch + CRAWL_DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  try {
    return await fetchHtml(url);
  } finally {
    lastFetch = Date.now();
  }
}

// A Staff Picks page to its use page URLs in page order, and whether a next page exists.
export function uses(html) {
  const $ = cheerio.load(html);
  const seen = new Set();
  const out = [];
  $(".fiu-galleryItem a[href^='/uses/']").each((_, a) => {
    const path = $(a).attr("href").split(/[?#]/)[0];
    if (!USE.test(path)) return;
    const ref = `${BASE}${path.replace(/\/$/, "")}`;
    if (!seen.has(ref) && seen.add(ref)) out.push(ref);
  });
  return { uses: out, next: $(".fiu-pagination .next a").length > 0 };
}

const fold = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const compact = (s) => fold(s).replace(/[^a-z0-9]/g, "");

// Whether a registrable domain reads as the use's name: its first label holds a
// distinctive word of the name ("scapinoballet.nl" for Scapino Ballet Rotterdam),
// is held by the name run together ("kunsthalmechelen.be"), or spells the name's
// initials ("lfs.org.uk" for London Film School).
export function domainMatchesName(domain, useName) {
  const label = domain.split(".")[0].replace(/-/g, "");
  const words = fold(useName).split(/[^a-z0-9]+/).filter(Boolean);
  if (words.some((w) => w.length >= 4 && !/^\d+$/.test(w) && !GENERIC.has(w) && label.includes(w))) return true;
  if (label.length >= 4 && compact(useName).includes(label)) return true;
  const initials = words.filter((w) => !GENERIC.has(w) && !/^(of|de|la|le|du)$/.test(w) && !/^\d+$/.test(w)).map((w) => w[0]).join("");
  return label.length >= 2 && initials.length >= 2 && label === initials;
}

// An href to a site home page URL and its domain, or null for our own pages,
// galleries, social and reference links, and pages deep inside a site.
function homeLink(href) {
  let u;
  try {
    u = new URL(href.trim(), BASE);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || OWN.test(u.hostname) || !LANG_ROOT.test(u.pathname)) return null;
  const domain = candidateDomain(u.href);
  if (!domain || BLOCKLIST.includes(domain) || REFERENCE.has(domain)) return null;
  u.search = "";
  u.hash = "";
  return { url: u.href, domain };
}

// "Golden Sardine website" to "Golden Sardine", "Maison Saint-Gervais 2024/25
// identity" to "Maison Saint-Gervais 2024/25"; a name listing several things
// ("Inside Youth Basketball 2025 report, Luka Dončić Foundation identity") to null.
export function siteName(headline) {
  const n = headline.replace(/\s+/g, " ").trim().replace(/(\s+(web ?site|site|identity|branding|rebrand))+$/i, "").trim();
  return n && !n.includes(",") ? n : null;
}

// A use page to { url, name, industry }, or null when no link reads as the site.
export function entry(html) {
  const $ = cheerio.load(html);
  const headline = $("h1.fiu-showUse__name, h1").first().text().trim();
  if (!headline) return null;
  const hrefs = (sel) => $(sel).map((_, a) => $(a).attr("href")).get();
  const text = hrefs(".fiu-showUse__text a[href]").map(homeLink).filter(Boolean);
  const sources = hrefs(".fiu-attribution__sourceUrl a[href]").map(homeLink).filter(Boolean);
  const site =
    [...text, ...sources].find((l) => domainMatchesName(l.domain, headline)) ??
    text.find((l) => sources.some((s) => s.domain === l.domain));
  if (!site) return null;
  const topics = hrefs(".fiu-metaList--topics a[href*='/topics/']").map((h) => h.split("/").pop());
  return { url: site.url, name: siteName(headline), industry: topics.map((t) => INDUSTRY[t]).find(Boolean) ?? null };
}

export async function* listing({ limit }) {
  const domains = new Set();
  let yielded = 0;
  for (let page = 1; page <= MAX_PAGES && yielded < limit; page++) {
    const { uses: list, next } = uses(await politeFetch(page === 1 ? LIST : `${LIST}&page=${page}`));
    if (!list.length) {
      if (page === 1) console.warn(`[${name}] no uses on the first Staff Picks page; its format may have changed`);
      return;
    }
    const known = await knownSourceRefs(list);
    for (const ref of list) {
      if (yielded >= limit) return;
      if (known.has(ref)) continue;
      const e = entry(await politeFetch(ref));
      if (!e) continue;
      const domain = candidateDomain(e.url);
      if (!domain || domains.has(domain)) continue;
      domains.add(domain);
      yielded++;
      yield { url: e.url, name: e.name, industryHint: e.industry, sourceRef: ref };
    }
    if (!next) return;
  }
}
