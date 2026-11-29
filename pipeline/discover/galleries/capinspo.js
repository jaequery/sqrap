// Capinspo (capinspo.com), "a living archive curated by Bureau Capcap", a French
// design studio: 66 sites in late November 2026, numbered in the order they were
// picked since August 2022 and still added every month or two in 2026. Its manifesto
// names what it looks for (innovative design, technical excellence, brand identity,
// UX, attention to detail). About half are studios and agencies (basement., Athletics,
// Detroit, Haptic, MILL3, Lama Lama, How&How, Toil), the rest designer, developer and
// photographer portfolios (Dennis Snellenberg, Aristide Benoist, Camille Mormal,
// Zhenya Rynzhuk), a few architects, institutions and startups (Cohere, Ada).
// The home page carries the whole archive as window.__INITIAL_DATA__ = { sites: [{
// slug, numero, titre, url, tags, dateCreated }] }, so one fetch reads every site; a
// site's /site/<slug> page is its source, and sites already stored are skipped. The
// curator's own studio (bureaucapcap.com, entry 35) is passed over, as are picks
// deep inside a larger site (vwlab.io/products/web-animations); language roots
// (cohere.com/fr, tux.co/en) are kept. Tags map to industry.
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://capinspo.com";
// A site's home page, or one or two language segments like /fr, /en-eu or /gb/en.
const LANG_ROOT = /^(?:\/[a-z]{2}(?:[-_][a-z]{2})?){0,2}\/?$/i;
const OWN = /(^|\.)(capinspo|bureaucapcap)\.com$/i;

export const name = "capinspo";

const INDUSTRY = {
  "Studio / Agency": "Agency & Portfolio",
  Designer: "Agency & Portfolio",
  Developer: "Agency & Portfolio",
  Photographer: "Agency & Portfolio",
  Filmmaker: "Agency & Portfolio",
  "3D artist": "Agency & Portfolio",
  Architect: "Architecture & Interior",
};

// The sites in the page's window.__INITIAL_DATA__, newest pick first.
export function sites(html) {
  const m = /window\.__INITIAL_DATA__\s*=\s*(\{.*?\})\s*;?\s*<\/script>/s.exec(html);
  if (!m) return [];
  let data;
  try {
    data = JSON.parse(m[1]);
  } catch {
    return [];
  }
  const out = [];
  for (const s of Array.isArray(data?.sites) ? data.sites : []) {
    if (typeof s?.slug !== "string" || typeof s.url !== "string") continue;
    let url;
    try {
      url = new URL(s.url);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || OWN.test(url.hostname)) continue;
    url.search = "";
    url.hash = "";
    url.pathname = url.pathname.replace(/\/index\.html?$/i, "/");
    const tags = Array.isArray(s.tags) ? s.tags : [];
    out.push({
      slug: s.slug,
      numero: Number(s.numero) || 0,
      url: url.href,
      name: String(s.titre ?? "").trim() || null,
      industry: tags.map((t) => INDUSTRY[t]).find(Boolean) ?? null,
    });
  }
  return out.sort((a, b) => b.numero - a.numero);
}

export async function* listing({ limit }) {
  const found = sites(await fetchHtml(`${BASE}/`));
  if (!found.length) {
    console.warn(`[${name}] no sites in the home page data; its format may have changed`);
    return;
  }
  const refs = found.map((s) => `${BASE}/site/${s.slug}`);
  const known = await knownSourceRefs(refs);
  const domains = new Set();
  let yielded = 0;
  for (const [i, s] of found.entries()) {
    if (yielded >= limit) return;
    if (known.has(refs[i]) || !LANG_ROOT.test(new URL(s.url).pathname)) continue;
    const domain = candidateDomain(s.url);
    if (!domain || domains.has(domain)) continue;
    domains.add(domain);
    yielded++;
    yield { url: s.url, name: s.name, industryHint: s.industry, sourceRef: refs[i] };
  }
}
