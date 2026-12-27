// Agency Gallery (agencygallery.com), "a curated library of the best agency websites in
// the world": about 290 creative, design, branding, marketing and development agency
// sites in late December 2026 (Pacome, Locomotive, Lusion, Copula, Share Bien, K72...),
// added since February 2026 and every week since, each captured section by section.
// It is run by Velox Themes, a template maker: every submission is reviewed by hand
// before it is listed, but the grid also sells sponsored placement and the site states
// no design criteria, so it keeps the normal quality bar.
//
// Its /llms-full.txt lists every agency, newest first, in one file:
//   ### <name>
//   - Gallery page: https://agencygallery.com/gallery/<slug>
//   - Website: <url>
//   - Industries: Branding, Web Design, ...
//   - Added: <yyyy-mm-dd>
// so one fetch per run reads the whole gallery; the gallery page is a site's source
// and sites already stored are skipped. Picks deep inside a larger site are passed
// over, language roots kept. Its industries are the agency's services, so most sites
// are Agency & Portfolio; the few that are not agencies (an architecture studio, a
// hotel group, a music brand) map to their own industry. robots.txt allows every
// crawler outside /api/ and /fragments/.
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://agencygallery.com";
// A site's home page, or one or two language segments like /en or /gb/en.
const LANG_ROOT = /^(?:\/[a-z]{2}(?:[-_][a-z]{2})?){0,2}\/?(?:index\.html?)?$/i;
const OWN = /(^|\.)agencygallery\.com$/i;
const GALLERY = /^https:\/\/agencygallery\.com\/gallery\/[^/\s?#]+$/i;

export const name = "agencygallery";

// Checked in order: the first of a site's industries listed here names it.
const INDUSTRY = [
  ["Architecture", "Architecture & Interior"],
  ["Real Estate", "Real estate"],
  ["Travel", "Travel"],
  ["Music", "Music"],
];

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

// The llms-full.txt text to its agencies [{ name, ref, url, industry, added }], in file
// order (newest first), one per gallery page.
export function agencies(text) {
  const body = String(text).split(/^## Guides\b/m)[0];
  const out = new Map();
  for (const block of body.split(/^### /m).slice(1)) {
    const field = (key) => clean(block.match(new RegExp(`^- ${key}:\\s*(.+)$`, "m"))?.[1]);
    const ref = field("Gallery page").replace(/\/+$/, "");
    if (!GALLERY.test(ref) || out.has(ref)) continue;
    let url;
    try {
      url = new URL(field("Website"));
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || OWN.test(url.hostname)) continue;
    url.search = "";
    url.hash = "";
    const industries = field("Industries").split(",").map(clean);
    out.set(ref, {
      name: clean(block.split("\n")[0]) || null,
      ref,
      url: url.href,
      industry: INDUSTRY.find(([k]) => industries.includes(k))?.[1] ?? "Agency & Portfolio",
      added: field("Added"),
    });
  }
  return [...out.values()];
}

export async function* listing({ limit }) {
  const found = agencies(await fetchHtml(`${BASE}/llms-full.txt`));
  if (!found.length) {
    console.warn(`[${name}] no agencies in llms-full.txt; its format may have changed`);
    return;
  }
  const known = await knownSourceRefs(found.map((a) => a.ref));
  const domains = new Set();
  let yielded = 0;
  for (const a of found) {
    if (yielded >= limit) return;
    if (known.has(a.ref) || !LANG_ROOT.test(new URL(a.url).pathname)) continue;
    const domain = candidateDomain(a.url);
    if (!domain || domains.has(domain)) continue;
    domains.add(domain);
    yielded++;
    yield { url: a.url, name: a.name, industryHint: a.industry, sourceRef: a.ref };
  }
}
