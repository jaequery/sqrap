// Made on Tilda (tilda.cc/madeontilda), the Tilda website builder's own gallery
// of its users' sites: anyone can send a link, and Tilda's designers pick the
// outstanding ones and publish them, each credited to its designer. The
// English gallery holds about 780 picks in late November 2026, about 140 a
// year since 2020: studios, hotels, architects, jewellers, skincare and
// fashion shops, events, magazines and portfolios, from Europe, the Gulf and
// the US. It is a platform showcase, so it keeps the normal quality bar.
//
// The page renders in the browser from a JSON API on mot.tildacdn.com:
// /api/ui/getsiteslist/?category=all&lang=en&slice=<n> answers 36 picks per
// slice, newest published first, with `nextslice` set while more remain (about
// 22 slices). Each record names the site's URL, a category code and a title,
// so no page per site is fetched; there is no page per pick, so the gallery
// page is the sourceRef, and sites already stored are skipped by domain. Picks
// on Tilda's own hosts (x.tilda.ws, about a fifth, many of them one-off
// projects without a domain of their own) are skipped, as are picks deep
// inside a larger site (zonesilenziose.it/lascuoladellemogli), since the home
// page Sqrap captures is not what was picked; language roots (/en/) are kept.
// That leaves about 580 sites.
// tilda.cc's robots.txt allows /madeontilda/; mot.tildacdn.com has none.
import { knownDomains } from "../../../lib/db.js";
import { allowedByRobots, fetchJson } from "../http.js";
import { candidateDomain } from "../normalize.js";

const GALLERY = "https://tilda.cc/madeontilda/";
const API = "https://mot.tildacdn.com/api/ui/getsiteslist/";
const OWN = /(^|\.)(tilda\.(cc|ws|ru|pro)|tildacdn\.(com|net))$/i;
const LANG_ROOT = /^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/?)?$/i;
const MAX_SLICES = 60;

export const name = "madeontilda";

// The gallery's category codes → lib/taxonomy.js INDUSTRIES. Business (bu),
// event (ev), personal (pr) and other (ot) say nothing about the industry.
const CATEGORY_INDUSTRY = {
  st: "E-commerce",
  ed: "Media & Publishing",
  pf: "Agency & Portfolio",
  cu: "Education",
};

const sliceUrl = (n) => `${API}?category=all&lang=en${n > 1 ? `&slice=${n}` : ""}`;

// A slice's records to candidates, in order. Picks on Tilda's hosts, off a
// site's home page or with no usable URL are dropped.
export function entries(data) {
  const out = [];
  for (const r of Array.isArray(data?.sites) ? data.sites : []) {
    if (typeof r?.url !== "string") continue;
    let u;
    try {
      u = new URL(r.url.trim());
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol) || OWN.test(u.hostname) || !LANG_ROOT.test(u.pathname) || u.search) continue;
    out.push({
      url: u.href,
      name: r.title?.trim() || null,
      industryHint: CATEGORY_INDUSTRY[r.category] ?? null,
      sourceRef: GALLERY,
    });
  }
  return out;
}

export async function* listing({ limit }) {
  if (!(await allowedByRobots(GALLERY)) || !(await allowedByRobots(sliceUrl(1)))) {
    console.warn(`[${name}] robots.txt disallows ${GALLERY}`);
    return;
  }
  const domains = new Set();
  let yielded = 0;
  for (let n = 1; n <= MAX_SLICES && yielded < limit; n++) {
    const data = await fetchJson(sliceUrl(n));
    if (n === 1 && !Array.isArray(data?.sites)) {
      console.warn(`[${name}] no sites in ${sliceUrl(1)}; its format may have changed`);
      return;
    }
    const batch = entries(data);
    const known = await knownDomains(batch.map((e) => candidateDomain(e.url)).filter(Boolean));
    for (const e of batch) {
      if (yielded >= limit) return;
      const domain = candidateDomain(e.url);
      if (!domain || domains.has(domain) || known.has(domain)) continue;
      domains.add(domain);
      yielded++;
      yield e;
    }
    if (!data?.nextslice || !data.sites?.length) return;
  }
}
