import { listArgs } from "../../../lib/api";
import { clientIp, limited } from "../../../lib/auth";
import { EmbeddingsDisabled } from "../../../lib/embeddings";
import { RELATED_KINDS, RELATED_Q, relatedItems } from "../../../lib/related";

export const dynamic = "force-dynamic";

// "Closest matches" under a browse search with few keyword results
// (lib/sqrap.js renderList): sites, screens or sections of the public sites
// whose text vector is closest in meaning to `q` (lib/related.js). It embeds
// `q` on this function's CPU, so the rate limit is checked first. Keyless,
// and never charged against an agent key's quota.
//
// GET ?q&kind=sites|screens|sections&<the list filters> -> { data: { items, total } }
// in the browse card shapes, at most 24; `items` is empty when nothing is close
// enough or no site has a text vector yet. 400 for a `q` outside 3-100
// characters or an unknown kind, 429 over the rate limit, 503 while the text
// model cannot run.
const RATE = { n: 30, windowMs: 60 * 1000 }; // per client

const fail = (status, message, headers = {}) =>
  Response.json({ error: { message } }, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function GET(request) {
  const [filters] = listArgs(request);
  const q = filters.q.trim();
  const kind = new URL(request.url).searchParams.get("kind") || "sites";
  if (!RELATED_KINDS.includes(kind)) return fail(400, `kind must be one of ${RELATED_KINDS.join(", ")}.`);
  if (q.length < RELATED_Q.min || q.length > RELATED_Q.max) return fail(400, `q must be ${RELATED_Q.min} to ${RELATED_Q.max} characters.`);
  // The socket peer (or, behind a local proxy, the hop it added), as the auth routes do.
  if (limited(`related:${clientIp(request.headers)}`, RATE.n, RATE.windowMs)) {
    return fail(429, "Too many requests. Try again in a minute.", { "Retry-After": "60" });
  }
  try {
    const items = await relatedItems(q, kind, filters);
    return Response.json({ data: { items, total: items.length } },
      { headers: { "Cache-Control": "s-maxage=300, stale-while-revalidate=600" } });
  } catch (err) {
    if (err instanceof EmbeddingsDisabled) return fail(503, "Closest matches are unavailable right now.");
    console.error(err);
    return fail(500, "Could not read the library");
  }
}
