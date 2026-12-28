// Discovery through the operator API (app/api/operator/discovery and /sites):
// the galleries are read on the client (pipeline/discover, over
// pipeline/store-api.js), which asks here what is already known, keeps its
// place in paged galleries here and hands in what it found. Server only.
import { z } from "zod";
import { galleryCursor, knownDomains, knownSourceRefs, setGalleryCursor } from "./db.js";
import { checked, httpError } from "./operator.js";
import { isCountryCode } from "./regions.js";
import { INDUSTRIES } from "./taxonomy.js";

const MAX_KNOWN = 5000;
const strings = z.array(z.string().max(2000)).max(MAX_KNOWN).default([]);
const text = (max) => z.string().transform((s) => s.replace(/\0/g, "").slice(0, max)).nullish();

const KNOWN = z.object({ domains: strings, refs: strings });
const CURSOR = z.object({ name: z.string().regex(/^[\w:,. -]{1,100}$/), page: z.number().int().min(0).max(1e6).optional() });
const SITES = z.array(z.object({
  url: z.string().min(1).max(2000), source: z.string(), sourceRef: text(2000), name: text(200),
  // Hints for the judge, which decides both itself: an unknown one is dropped.
  industryHint: z.enum(INDUSTRIES).nullish().catch(null), countryHint: z.string().refine(isCountryCode).nullish().catch(null),
})).min(1).max(100);

// Which of these domains and source references some site already has.
export async function known(body) {
  const { domains, refs } = checked(KNOWN, body);
  const [d, r] = await Promise.all([domains.length ? knownDomains(domains) : [], refs.length ? knownSourceRefs(refs) : []]);
  return { domains: [...d], refs: [...r] };
}

// Reads a gallery's cursor, or with `page` moves it. Returns { page }.
export async function cursor(body) {
  const { name, page } = checked(CURSOR, body);
  if (page !== undefined) await setGalleryCursor(name, page);
  return { page: page ?? (await galleryCursor(name)) };
}

// Adds discovered sites under the gallery they came from, with the same checks
// as `npm run discover` (opt-outs, galleries, shared hosts). Returns
// { results: [{ url, result }] }: "inserted", "known" or why it was refused.
export async function addSites(body) {
  const { addCandidate, sourceNames } = await import("../pipeline/discover/index.js");
  const sites = checked(SITES, body);
  const names = new Set(sourceNames());
  const results = [];
  for (const { source, ...candidate } of sites) {
    if (!names.has(source)) throw httpError(422, `Unknown source ${source.slice(0, 40)}`, { code: "invalid" });
    results.push({ url: candidate.url, result: await addCandidate(candidate, source).catch((err) => err.message) });
  }
  return { results };
}
