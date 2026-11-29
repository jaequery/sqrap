// loadmo.re, "Mobile Web Design Archive by Kim Boutin": a curated archive of
// distinctive mobile websites and unconventional digital experiences, kept by the
// designer Kim Lê Boutin since 2021, about 385 posts in late November 2026 (studio
// and designer portfolios such as Base Design, Your Majesty and Narrow Design,
// cultural institutions, exhibitions, editorial and music sites, net art). Anyone
// may submit a site; the curator picks what is posted, so it is a curated source.
// The Kirby-built archive lists posts newest first, 30 a page (/, /page:2 ...),
// each with its /posts/<slug> page; that page carries the site's URL
// (#post-url-input) and its tags, so one is fetched per post not yet stored as a
// site's sourceRef. Tags are mapped to industry where one fits. Picks deep inside
// a larger site are skipped, language roots (/en) kept. robots.txt allows
// everything but asks for a Crawl-delay of 10 seconds, which the shared fetcher
// does not read, so this adapter spaces its own requests 10 seconds apart.
import * as cheerio from "cheerio";
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://loadmo.re";
const POST = /^\/posts\/[a-z0-9-]+\/?$/i;
// A site's home page, or one or two language segments like /en or /gb/en.
const LANG_ROOT = /^(?:\/[a-z]{2}(?:[-_][a-z]{2})?){0,2}\/?$/i;
const OWN = /(^|\.)loadmo\.re$/i;
const CRAWL_DELAY_MS = 10000;
const MAX_PAGES = 30;

const INDUSTRY = {
  portfolio: "Agency & Portfolio",
  "e-commerce": "E-commerce",
  fashion: "Fashion",
  music: "Music",
  editorial: "Media & Publishing",
  "online-magazine": "Media & Publishing",
  educational: "Education",
  game: "Entertainment",
};

export const name = "loadmore";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastFetch = 0;

// fetchHtml, at most one request to loadmo.re every CRAWL_DELAY_MS (its robots.txt).
async function politeFetch(url) {
  const wait = lastFetch + CRAWL_DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  try {
    return await fetchHtml(url);
  } finally {
    lastFetch = Date.now();
  }
}

// An archive page to its posts [{ ref, name }] in page order, and whether a next page exists.
export function posts(html) {
  const $ = cheerio.load(html);
  const seen = new Set();
  const out = [];
  $("#posts .post").each((_, el) => {
    const href = $(el).find("a[href]").first().attr("href");
    let u;
    try {
      u = new URL(href, BASE);
    } catch {
      return;
    }
    if (!OWN.test(u.hostname) || !POST.test(u.pathname)) return;
    const ref = `${BASE}${u.pathname.replace(/\/$/, "")}`;
    if (seen.has(ref)) return;
    seen.add(ref);
    out.push({ ref, name: $(el).find(".post-sitename").first().text().trim() || null });
  });
  return { posts: out, next: $("#next[href], a.next-page[href]").length > 0 };
}

// A post page to { url, tags }, or null when it names no outside site.
export function entry(html) {
  const $ = cheerio.load(html);
  const raw = ($("#post-url-input").attr("value") || $("#post-link-visit").attr("href") || "").trim();
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!raw || !/^https?:$/.test(url.protocol) || OWN.test(url.hostname)) return null;
  url.search = "";
  url.hash = "";
  const tags = $(".post-tags a[href]")
    .map((_, a) => decodeURIComponent(($(a).attr("href").match(/\/tag:([^/?#]+)/) ?? [])[1] ?? "").toLowerCase())
    .get()
    .filter(Boolean);
  return { url: url.href, tags };
}

export const industryFor = (tags) => tags.map((t) => INDUSTRY[t]).find(Boolean) ?? null;

export async function* listing({ limit }) {
  const domains = new Set();
  let yielded = 0;
  for (let page = 1; page <= MAX_PAGES && yielded < limit; page++) {
    const { posts: list, next } = posts(await politeFetch(page === 1 ? BASE : `${BASE}/page:${page}`));
    if (!list.length) {
      if (page === 1) console.warn(`[${name}] no posts on the archive's first page; its format may have changed`);
      return;
    }
    const known = await knownSourceRefs(list.map((p) => p.ref));
    for (const p of list) {
      if (yielded >= limit) return;
      if (known.has(p.ref)) continue;
      const e = entry(await politeFetch(p.ref));
      if (!e || !LANG_ROOT.test(new URL(e.url).pathname)) continue;
      const domain = candidateDomain(e.url);
      if (!domain || domains.has(domain)) continue;
      domains.add(domain);
      yielded++;
      yield { url: e.url, name: p.name, industryHint: industryFor(e.tags), sourceRef: p.ref };
    }
    if (!next) return;
  }
}
