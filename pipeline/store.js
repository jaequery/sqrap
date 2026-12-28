// Where discovery and capture keep what they find. By default that is Postgres
// and the shots store (./store-db.js, loaded on first use); a machine without
// those keys calls useStore() with ./store-api.js, which sends the same calls
// to the operator API. Discovery and capture code imports this module, never
// lib/db.js, so there is one copy of it for both.
let current = null;

export function useStore(store) {
  current = store;
}

const via = (name) => async (...args) => {
  current ??= await import("./store-db.js");
  return current[name](...args);
};

/* ---------- Discovery ---------- */

// The subset of `domains` some site already has, and of `refs` already stored
// as some site's source_ref (Sets).
export const knownDomains = via("knownDomains");
export const knownSourceRefs = via("knownSourceRefs");
// The page a paged gallery adapter last reached, or null.
export const galleryCursor = via("galleryCursor");
export const setGalleryCursor = via("setGalleryCursor");
// addCandidate(candidate, source): stores one candidate. Returns "inserted",
// "known" or the refusal reason.
export const addCandidate = via("addCandidate");

/* ---------- Capture ---------- */

// isOptedOut(domain, { site, url }): the site being captured and the page about
// to be loaded, when there is one.
export const isOptedOut = via("isOptedOut");
// The site to capture: its current row for an id or a row.
export const loadSite = via("loadSite");
// { dir, put(path, data) } for one page's images, whose paths start with `dir`.
export const openImages = via("openImages");
export const startHome = via("startHome");
// saveHome(site, page, images) and saveSubpage(site, page, images): `page` is
// what capturePage measured, `images` what openImages returned.
export const saveHome = via("saveHome");
export const saveSubpage = via("saveSubpage");
// The same for one page captured again outside a run; only with a database.
export const replacePage = via("replacePage");
export const failHome = via("failHome");
// finishSubpages(site, paths, skipped): the subpages this capture picked, and
// { path, code, message } of those it could not capture.
export const finishSubpages = via("finishSubpages");
