// Founders, Inc. (f.inc). Its sitemap lists one /portfolio/<slug> page per
// company; each page has a JSON-LD Organization with the company's name,
// one-line description and links (`sameAs`: its website, and sometimes X or
// LinkedIn profiles). The pages name no industry. f.inc publishes no cohorts,
// so `batch` and `year` are null for every company. robots.txt welcomes
// crawlers to the portfolio.
import * as cheerio from "cheerio";
import { fetchHtml } from "../discover/http.js";
import { siteUrl, withDetails } from "./util.js";

const BASE = "https://f.inc";

export const name = "finc";
export const hasCohortYears = false;
export const websiteOnDetails = true;

// `years` is ignored: there are no cohort years to filter on.
export async function roster() {
  const $map = cheerio.load(await fetchHtml(`${BASE}/sitemap.xml`), { xml: true });
  const refs = $map("url > loc").map((_, el) => $map(el).text().trim()).get()
    .filter((u) => /^https:\/\/f\.inc\/portfolio\/[^/]+\/?$/.test(u));
  if (!refs.length) throw new Error(`[${name}] no /portfolio/ pages in the sitemap; its format may have changed`);
  return [...new Set(refs)].map((companyUrl) => ({ name: null, batch: null, year: null, companyUrl }));
}

// Hosts (and their subdomains) of the profiles that `sameAs` lists next to the website.
const PROFILE_HOSTS = [
  "x.com", "twitter.com", "linkedin.com", "instagram.com", "facebook.com", "threads.net", "threads.com",
  "bsky.app", "youtube.com", "tiktok.com", "github.com", "discord.gg", "discord.com", "t.me", "crunchbase.com",
];
const isProfile = (url) => {
  const { hostname } = new URL(url);
  return PROFILE_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`));
};

// The page's JSON-LD Organization, or null.
function organization($) {
  for (const el of $("script[type='application/ld+json']").get()) {
    try {
      const org = [JSON.parse($(el).text())].flat().find((d) => d?.["@type"] === "Organization");
      if (org) return org;
    } catch {
      // not valid JSON: try the next block
    }
  }
  return null;
}

const text = (value) => (typeof value === "string" ? value.trim() : "");

export async function details(row) {
  const org = organization(cheerio.load(await fetchHtml(row.companyUrl)));
  const links = [org?.sameAs ?? []].flat().map(siteUrl).filter(Boolean);
  return {
    ...row,
    name: text(org?.name) || row.name,
    website: links.find((url) => !isProfile(url)) ?? null,
    oneLiner: text(org?.description) || undefined,
  };
}

export async function companies({ log } = {}) {
  return withDetails({ name, details }, await roster(), log);
}
