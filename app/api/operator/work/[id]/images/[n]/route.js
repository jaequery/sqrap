import { operatorRoute } from "../../../../../../../lib/operator";
import { runOf } from "../../../../../../../lib/operator-leases";
import { workImage } from "../../../../../../../lib/operator-work";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Image `n` (from 1) of an item the run holds, as the judge sees it: a page
// shot, or a sheet of labelled section crops. One image per response keeps each
// far below Vercel's 4.5 MB limit.
export const GET = operatorRoute(async (request, { params }) => {
  const { id, n } = await params;
  const jpeg = await workImage({ id, run: runOf(request), n: Number(n) });
  return new Response(jpeg, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Robots-Tag": "noai, noimageai" } });
});
