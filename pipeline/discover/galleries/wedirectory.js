// WeDirectory (we.directory), "a curated discovery platform and index of creative and
// cultural websites": about 14,000 submitted "W-Card" profiles of artists, studios,
// brands and institutions in late November 2026. The directory itself takes any
// submission, and its editors' grade (quality_status: top_curated, curated, approved,
// limited, rejected) rates the profile, not the site's design (its top grade takes in
// Instagram pages, marketplaces and an app-builder page), so the directory, /browse
// (a fresh random sample of graded profiles on every request) and the category pages
// are not read. Only its two picks made for the website's design are:
// - Project of the Week (/website-of-the-week), "a weekly selection of standout
//   creative websites on WeDirectory, including all current and past nominees": about
//   50 picks since August 2026 (film directors, photographers, furniture and jewellery
//   makers, studios such as AWP, Parker and edition.studio);
// - the Best Websites Award (/award/<year>), "Top 100 Websites in Art, Design and
//   Culture", judged on visual attractiveness and art direction: the 100 shortlisted
//   and longlisted winners of 2025 (2026's are announced in January 2027). Entry is
//   paid, so neither list is a curated source; both keep the normal quality bar.
// Both pages are server-rendered with each card's profile in the Next.js flight data
// ({ slug, website_url, w_card_title, category, country, full_name, is_week_pick, featured_at, award_status, ... }), so one fetch reads each list; a
// site's W-Card page (we.directory/<slug>) is its source, and sites already stored are
// skipped. A year's award page that is not up yet answers 404 and is skipped. Picks
// deep inside a larger site are passed over, language roots kept. Categories map to
// industry where one fits. robots.txt disallows only /api/, accounts and the editor.
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";
import { countryCode } from "../country.js";
import { flightData, objectAt } from "./catalog.js";
import { load } from "cheerio";

const BASE = "https://we.directory";
const FIRST_AWARD = 2025;
// A site's home page, or one or two language segments like /en or /gb/en.
const LANG_ROOT = /^(?:\/[a-z]{2}(?:[-_][a-z]{2})?){0,2}\/?(?:index\.html?)?$/i;
const OWN = /(^|\.)we\.directory$/i;
const SLUG = /^[a-z0-9][a-z0-9-]*$/i;

export const name = "wedirectory";

const INDUSTRY = {
  "architecture-and-spatial-design": "Architecture & Interior",
  "art-and-illustration": "Agency & Portfolio",
  "design-and-creative-studios": "Agency & Portfolio",
  "digital-media-and-technology": "Agency & Portfolio",
  "photography-and-visual-media": "Agency & Portfolio",
  "film-and-media": "Agency & Portfolio",
  "fashion-and-textile": "Fashion",
  "music-and-sound": "Music",
  "online-shops-and-creative-brands": "E-commerce",
  "performing-arts-and-live-events": "Entertainment",
  "writing-and-publishing": "Media & Publishing",
  "education-and-community": "Education",
};

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

// A W-Card title to the site's name: "Martí Arbaizar | Director and Filmmaker",
// "Studio Lugo — Interdisciplinary Design Studio", "Kajsa Melchior: Interior
// Architecture" and "Parker Studio is a global design studio." name the part before
// the separator; a title without one that opens with the profile's full_name
// ("Lucia Varai Fashion and Prop Stylist") names that. full_name alone is a person
// or a company's legal name (LUNARTIC PRODUCTIONS SL for a film director's site),
// so it is only the fallback.
export function cardName(title, fullName) {
  const t = clean(title);
  const person = clean(fullName);
  const parts = t.split(/\s+[|–—·-]\s+|:\s+|\s+is\s+(?:a|an|the)\s+/i);
  if (parts.length === 1 && person && t.toLowerCase().startsWith(`${person.toLowerCase()} `)) return person;
  const first = parts[0]?.trim() ?? "";
  return (first && first.length <= 60 ? first : person) || null;
}

// A list page's HTML to its profiles [{ slug, url, name, industry, country, featured,
// award }], in page order, one per slug; `keep` picks the profiles the list is about.
export function profiles(html, keep = () => true) {
  const text = flightData(load(html));
  const out = new Map();
  for (const m of text.matchAll(/\{"id":"[0-9a-f-]{36}","/g)) {
    const o = objectAt(text, m.index);
    if (!o || typeof o.slug !== "string" || !SLUG.test(o.slug) || typeof o.website_url !== "string") continue;
    if (out.has(o.slug) || !keep(o)) continue;
    let url;
    try {
      url = new URL(o.website_url.trim());
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || OWN.test(url.hostname)) continue;
    url.search = "";
    url.hash = "";
    out.set(o.slug, {
      slug: o.slug,
      url: url.href,
      name: cardName(o.w_card_title, o.full_name),
      industry: INDUSTRY[o.category] ?? null,
      country: countryCode(o.country),
      featured: typeof o.featured_at === "string" ? o.featured_at : "",
      award: typeof o.award_status === "string" ? o.award_status : null,
    });
  }
  return [...out.values()];
}

// The weekly picks, newest first.
async function weekPicks() {
  const found = profiles(await fetchHtml(`${BASE}/website-of-the-week`), (o) => o.is_week_pick === true);
  if (!found.length) console.warn(`[${name}] no picks in the Project of the Week data; its format may have changed`);
  return found.sort((a, b) => b.featured.localeCompare(a.featured));
}

// Each award year's winners, newest year first, shortlist before longlist.
async function awardWinners() {
  const out = [];
  for (let year = new Date().getUTCFullYear(); year >= FIRST_AWARD; year--) {
    let html;
    try {
      html = await fetchHtml(`${BASE}/award/${year}`);
    } catch (err) {
      if (/^HTTP 404 /.test(err.message)) continue;
      throw err;
    }
    const winners = profiles(html, (o) => typeof o.award_status === "string" || o.is_award_winner === true);
    out.push(...winners.filter((w) => w.award !== "longlisted"), ...winners.filter((w) => w.award === "longlisted"));
  }
  return out;
}

export async function* listing({ limit }) {
  const found = [...(await weekPicks()), ...(await awardWinners())];
  const refs = found.map((p) => `${BASE}/${p.slug}`);
  const known = refs.length ? await knownSourceRefs(refs) : new Set();
  const slugs = new Set();
  const domains = new Set();
  let yielded = 0;
  for (const [i, p] of found.entries()) {
    if (yielded >= limit) return;
    if (slugs.has(p.slug) || known.has(refs[i]) || !LANG_ROOT.test(new URL(p.url).pathname)) continue;
    slugs.add(p.slug);
    const domain = candidateDomain(p.url);
    if (!domain || domains.has(domain)) continue;
    domains.add(domain);
    yielded++;
    yield { url: p.url, name: p.name, industryHint: p.industry, countryHint: p.country, sourceRef: refs[i] };
  }
}
