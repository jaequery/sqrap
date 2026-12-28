// The direct store behind ./store.js: Postgres (lib/db.js) and the shots store
// (lib/shots.js), for the pipeline, the admin and every CLI that holds those keys.
import { getSite, getSiteByDomain, isOptedOut, recordEvent, upsertSite } from "../lib/db.js";
import { storeFailure, storeHome, storePage, storeSubpage, storeSubpagesDone } from "../lib/capture-store.js";
import { putShot } from "../lib/shots.js";
import { normalizeCandidate } from "./discover/normalize.js";

export { galleryCursor, knownDomains, knownSourceRefs, setGalleryCursor } from "../lib/db.js";
export { isOptedOut };

// Stores one candidate. Returns "inserted", "known" or the refusal reason.
export async function addCandidate(candidate, source) {
  const norm = await normalizeCandidate(candidate.url, { allowHosted: source !== "search" });
  if (norm.refused) return norm.refused;
  if (await getSiteByDomain(norm.domain)) return "known";
  const site = await upsertSite({
    domain: norm.domain,
    url: norm.url,
    name: candidate.name || null,
    industry: candidate.industryHint || null,
    country: candidate.countryHint || null,
    status: "discovered",
    source,
    sourceRef: candidate.sourceRef || null,
  });
  await recordEvent(site.id, "discovered", { source, sourceRef: candidate.sourceRef || null, from: candidate.url });
  return "inserted";
}

export const loadSite = async (siteOrId) => (typeof siteOrId === "string" ? getSite(siteOrId) : (await getSite(siteOrId.id)) ?? siteOrId);

export const openImages = (site) => ({ dir: `${site.id}/`, put: putShot });

export const startHome = (site) => upsertSite({ domain: site.domain, status: "capturing" });

export const saveHome = (site, page) => storeHome(site, page);
export const saveSubpage = (site, page) => storeSubpage(site, page);
// One page of a site again, outside a capture run (recapturePage).
export const replacePage = (site, page) => storePage(site, page);

// A site the pipeline claimed (queued) goes back to discovered on a retryable failure.
export const failHome = (site, err) => storeFailure(site, err, site.status === "queued" ? "discovered" : site.status);

export const finishSubpages = (site, paths, skipped) => storeSubpagesDone(site, paths, skipped);
