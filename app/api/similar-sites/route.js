import { clientIp, limited } from "../../../lib/auth";
import { similarSites } from "../../../lib/queries";

export const dynamic = "force-dynamic";

// "Similar sites" on a site page (#/app/<id>): other public sites whose text
// vector (site_embeddings) is closest to site `id`'s, most similar first. It
// reuses the stored vectors, so it needs no key, makes no embedding call and
// charges no agent quota.
//
// GET ?id=<site id>&limit -> { data: { items, total } } in the apps-grid card
// shape; `items` is empty when the site has no vector yet. 404 when `id` is not
// a public site.
const LIMIT = { default: 12, max: 24 };
const RATE = { n: 60, windowMs: 60 * 1000 }; // per client

const fail = (status, message) => Response.json({ error: { message } }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const id = sp.get("id") || "";
  if (!id || id.length > 100) return fail(404, "Not found");
  const n = Number.parseInt(sp.get("limit"), 10);
  const limit = Number.isFinite(n) ? Math.min(Math.max(n, 1), LIMIT.max) : LIMIT.default;
  // The socket peer (or, behind a local proxy, the hop it added), as the auth routes do.
  if (limited(`similar-sites:${clientIp(request.headers)}`, RATE.n, RATE.windowMs)) {
    return Response.json({ error: { message: "Too many requests. Try again in a minute." } },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
  }
  try {
    const items = await similarSites(id, limit);
    if (!items) return fail(404, "Not found");
    return Response.json({ data: { items, total: items.length } },
      { headers: { "Cache-Control": "s-maxage=300, stale-while-revalidate=600" } });
  } catch (err) {
    console.error(err);
    return fail(500, "Could not read the library");
  }
}
