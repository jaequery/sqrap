// pretzel.design, "Design worth keeping, saved from across the internet": Shahi's
// collection of shots, websites, startups and announcements, "saved by hand and
// curated one piece at a time". Its /websites section held about 260 live sites in
// late November 2026, each recorded as it moves (fintech: Mercury, Ramp, Plaid,
// Monzo, Nubank; studios: Porto Rocha, Dokument, Off-Brand, Framna; portfolios:
// rauno.me, paco.me, Frank Chimero; tools and SaaS), filed under one of six
// categories and tagged by color, style, interaction and topic.
// The served page renders 24 sites a view (newest first or most popular), and the
// Next.js flight data in it carries each one as { slug, title, sourceUrl,
// categorySlug, publishedAt }; its "Load more" asks /api/items, which robots.txt
// disallows, so only the server-rendered views are read: each category and each tag,
// newest first and then most popular, about 40 views reaching some 220 sites (the
// category-and-tag combinations add about 40 more for 140 more pages and are not
// read). An item's /i/<slug> page is its source; items already stored are skipped
// without a fetch, as is the sponsor strip (a /go/ redirect, not an item). Picks deep
// inside a larger site (teenage.engineering/products/ep-133, x.ai/bot) are skipped,
// language roots (stripe.com/gb, robinhood.com/gb/en) kept. Categories map to
// industry. It is one person's bookmarks rather than a stated design review, so it
// keeps the normal quality bar.
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://www.pretzel.design";
const CATEGORIES = ["", "agency", "portfolio", "saas", "fintech", "e-commerce", "tools"];
const TAGS = [
  "style:minimal", "style:maximal", "style:experimental", "color:dark", "color:light",
  "color:muted", "color:vibrant", "interaction:hover", "interaction:scroll",
  "interaction:transition", "topic:portfolio", "topic:fintech", "topic:mobile",
];
const SORTS = ["recent", "popular"];
// A site's home page, or one or two language segments like /gb, /en-eu or /gb/en.
const LANG_ROOT = /^(?:\/[a-z]{2}(?:[-_][a-z]{2})?){0,2}\/?$/i;
const OWN = /(^|\.)pretzel\.design$/i;

export const name = "pretzel";

const INDUSTRY = {
  agency: "Agency & Portfolio",
  portfolio: "Agency & Portfolio",
  saas: "SaaS",
  fintech: "Finance",
  "e-commerce": "E-commerce",
};

// The listing views in the order they are read: new picks first.
export function views() {
  const out = [];
  for (const sort of SORTS) {
    for (const category of CATEGORIES) out.push(`${BASE}/websites?sort=${sort}${category ? `&category=${category}` : ""}`);
  }
  for (const sort of SORTS) for (const tag of TAGS) out.push(`${BASE}/websites?sort=${sort}&tag=${tag}`);
  return out;
}

// The page's Next.js flight data (self.__next_f.push([1, "..."]) chunks) as one string.
export function flight(html) {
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

// The JSON object starting at `start`, or null when it does not close.
function objectAt(text, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

// A page title to the site's name: the part naming the domain ("Banking & Beyond |
// Revolut United Kingdom" on revolut.com is "Revolut United Kingdom"), else the first.
export function shortName(title, url) {
  const parts = String(title ?? "").split(/\s+[|–—·]\s+/).map((p) => p.trim()).filter(Boolean);
  const label = (candidateDomain(url) ?? "").split(".")[0].toLowerCase();
  return (label && parts.find((p) => p.toLowerCase().replace(/[^a-z0-9]/g, "").includes(label))) || parts[0] || null;
}

// A listing page to [{ slug, url, name, category }], website items only.
export function items(html) {
  const text = flight(html);
  const out = [];
  const seen = new Set();
  for (const m of text.matchAll(/\{"id":"[^"]+","slug":"/g)) {
    const o = objectAt(text, m.index);
    if (!o || o.sourceType !== "website" || typeof o.slug !== "string" || seen.has(o.slug)) continue;
    const href = o.websiteUrl || o.sourceUrl;
    let url;
    try {
      url = new URL(href);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || OWN.test(url.hostname)) continue;
    seen.add(o.slug);
    out.push({ slug: o.slug, url: url.href, name: shortName(o.title, url.href), category: o.categorySlug ?? null });
  }
  return out;
}

export async function* listing({ limit }) {
  const slugs = new Set();
  const domains = new Set();
  let yielded = 0;
  let read = 0;
  for (const view of views()) {
    if (yielded >= limit) return;
    let found;
    try {
      found = items(await fetchHtml(view)).filter((it) => !slugs.has(it.slug));
    } catch (err) {
      console.warn(`[${name}] skipping ${view}: ${err.message}`);
      continue;
    }
    read++;
    for (const it of found) slugs.add(it.slug);
    const refs = found.map((it) => `${BASE}/i/${it.slug}`);
    const known = await knownSourceRefs(refs);
    for (const [i, it] of found.entries()) {
      if (yielded >= limit) return;
      const ref = refs[i];
      if (known.has(ref) || !LANG_ROOT.test(new URL(it.url).pathname)) continue;
      const domain = candidateDomain(it.url);
      if (!domain || domains.has(domain)) continue;
      domains.add(domain);
      yielded++;
      yield { url: it.url, name: it.name, industryHint: INDUSTRY[it.category] ?? null, sourceRef: ref };
    }
  }
  if (read && !slugs.size) console.warn(`[${name}] no website items in the listing; its format may have changed`);
}
