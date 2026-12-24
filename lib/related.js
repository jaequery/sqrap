// "Closest matches" under a browse search that found little (/api/related):
// public sites ranked by how close their text vector (site_embeddings, BGE
// small, pipeline/embed-sites.js) is to the visitor's query, and for the
// screens and sections views the items of the best of those sites. Server only.
//
// It reuses find_designs' pieces (lib/agent-api.js agentMatch) but never
// relaxes a filter: every filter the visitor set holds for every item. Text
// vectors are only ever compared with the query's text vector, never with the
// image vectors.
import { diversify, embedWithin } from "./agent-api.js";
import { embedTexts, EMBED_MODEL, TEXT_EMBED_MODEL, vectorText } from "./embeddings.js";
import { hasSiteTextVectors, matchScreens, matchSections, matchSiteSignals, screenOut, sectionOut, siteCards } from "./queries.js";

export const RELATED_KINDS = ["sites", "screens", "sections"];
export const RELATED_LIMIT = 24;
// The query's length in characters: at least MIN (shorter ones match nearly
// anything), at most MAX (the lists cut `q` there too, cleanFilters).
export const RELATED_Q = Object.freeze({ min: 3, max: 100 });

// The lowest cosine similarity (query vs site text) a site needs to count.
// BGE small scores bunch up: with its query instruction, a short query scores
// about 0.33-0.5 against unrelated site documents and rarely below. Chosen by
// embedding 14 site documents built like SITE_TEXT (Headspace, Calm, Stripe,
// Linear, Notion, Vercel, Allbirds, Airbnb, a news magazine, a studio,
// Coinbase, Duolingo, Peloton, Sweetgreen) and 40 queries (December 2026):
// real queries put their right site first at 0.59-0.74 ("calm meditation app"
// Calm 0.735, "payment api for developers" Stripe 0.657, "crypto exchange"
// Coinbase 0.705), while the best site for 20 gibberish queries ("asdfqwer",
// "qwer", "sdfghjkl", "foo bar baz") scored at most 0.581. 0.6 sits above all
// the gibberish and keeps most real matches; one-word queries such as "zen"
// (0.575) or "news" (0.596) fall just under it and show nothing, which is the
// cost of the margin. Re-check it with real queries after a model change.
export const RELATED_FLOOR = 0.6;
// Screens and sections come from at most this many of the closest sites.
const CANDIDATE_SITES = 24;

// Up to RELATED_LIMIT items of `kind` (browse card shapes) for query `q` under
// the list filters in `filters` (its `q` is ignored), most related first;
// screens and sections at most one per site before a second (diversify).
// [] when no public site has a text vector of the current model or none clears
// RELATED_FLOOR. Throws EmbeddingsUnavailable / EmbeddingsDisabled when the
// query cannot be embedded.
export async function relatedItems(q, kind, filters = {}) {
  if (!(await hasSiteTextVectors(TEXT_EMBED_MODEL))) return [];
  const qvec = await embedWithin("related", async (signal) =>
    vectorText((await embedTexts([q], { inputType: "search_query", signal })).vectors[0]));
  const input = { ...filters, q: "" };
  const sites = (await matchSiteSignals(input, { qvec, model: EMBED_MODEL, textModel: TEXT_EMBED_MODEL }))
    .filter((r) => r.text_sim != null && Number(r.text_sim) >= RELATED_FLOOR)
    .sort((a, b) => b.text_sim - a.text_sim || String(a.id).localeCompare(String(b.id)));
  if (!sites.length) return [];
  if (kind === "sites") return siteCards(sites.slice(0, RELATED_LIMIT).map((r) => r.id), input);

  const top = sites.slice(0, CANDIDATE_SITES);
  const sim = new Map(top.map((r) => [r.id, Number(r.text_sim)]));
  const query = kind === "sections" ? matchSections : matchScreens;
  const rows = await query(top.map((r) => r.id), input, { model: EMBED_MODEL });
  // An item ranks by its site; within a site a home page (or a section on it) first.
  for (const r of rows) r.match = sim.get(r.site_id) + (r.path === "/" ? 1e-6 : 0);
  // diversify picks the mix but returns it best match first, which groups a
  // site's items together: show each site's best item first, then its second.
  const nth = new Map();
  const picked = diversify(rows, RELATED_LIMIT).map((r) => {
    const n = nth.get(r.site_id) || 0;
    nth.set(r.site_id, n + 1);
    return { r, n };
  }).sort((a, b) => a.n - b.n || b.r.match - a.r.match);
  return picked.map(({ r }) => (kind === "sections" ? sectionOut : screenOut)(r));
}
