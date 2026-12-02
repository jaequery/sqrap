import { clientIp, limited } from "../../../lib/auth";
import { nearestToId, similarSource } from "../../../lib/embeddings";
import { cleanFilters, screenOut, sectionOut } from "../../../lib/queries";

export const dynamic = "force-dynamic";

// "More like this" for the browse UI (#/similar/<id>): sections or screens of
// other public sites that look like the section or home-page screen `id`, most
// similar first. It reuses the item's stored embedding, so it needs no key and
// costs no embedding call; uploads stay on the keyed /api/v1/similar.
//
// GET ?id=<section or screen id>&kind=sections|screens&type=<section type>&platform&limit
// -> { data: { kind, source, items, total, next: null } } in the browse card
// shapes, `source` being the query item. 404 when `id` is not a public section
// or screen, or has no embedding.
const KINDS = ["sections", "screens"];
const LIMIT = { default: 24, max: 48 };
const RATE = { n: 60, windowMs: 60 * 1000 }; // per client

const fail = (status, message) => Response.json({ error: { message } }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const id = sp.get("id") || "";
  if (!id || id.length > 100) return fail(404, "Not found");
  const kind = sp.get("kind") || "";
  if (kind && !KINDS.includes(kind)) return fail(400, `kind must be one of ${KINDS.join(", ")}`);
  const input = { section: sp.get("type") || sp.get("section") || "", platform: sp.get("platform") || "" };
  const f = cleanFilters(input);
  if ((input.section && !f.section) || (input.platform && !f.platform)) return fail(400, "Unknown filter value");
  const n = Number.parseInt(sp.get("limit"), 10);
  const limit = Number.isFinite(n) ? Math.min(Math.max(n, 1), LIMIT.max) : LIMIT.default;
  // The socket peer (or, behind a local proxy, the hop it added), as the auth routes do.
  if (limited(`similar:${clientIp(request.headers)}`, RATE.n, RATE.windowMs)) {
    return Response.json({ error: { message: "Too many requests. Try again in a minute." } },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
  }
  try {
    const res = await nearestToId(id, { kind, type: f.section, platform: f.platform, limit });
    if (!res.rows) return fail(404, "Not found");
    const source = await similarSource(res.ref);
    if (!source) return fail(404, "Not found");
    const shape = (k) => (k === "sections" ? sectionOut : screenOut);
    return Response.json({
      data: { kind: res.kind, source: shape(res.ref.kind)(source), items: res.rows.map(shape(res.kind)), total: res.rows.length, next: null },
    }, { headers: { "Cache-Control": "s-maxage=300, stale-while-revalidate=600" } });
  } catch (err) {
    console.error(err);
    return fail(500, "Could not read the library");
  }
}
