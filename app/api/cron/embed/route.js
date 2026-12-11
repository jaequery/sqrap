import { embedNew } from "../../../../pipeline/embed";

export const dynamic = "force-dynamic";
// Image embeddings for find_similar and More like this (SigLIP on this
// function's CPU, pipeline/embed.js), in their own function: next to the
// pipeline's two Chromium captures in /api/cron/pipeline, SigLIP's memory got
// that function killed for running out of its 3 GB.
//
// Every tick (vercel.json, every 5 minutes) embeds pending sections, then
// home-page screens, newest approvals first, for at most EMBED_MS, which ends
// well before the next tick so two runs do not embed the same rows.
export const maxDuration = 300;
const EMBED_MS = 240 * 1000;
const EMBED_LIMIT = 2000;

// Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`.
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Not found", { status: 404 });
  }
  const started = Date.now();
  const embeddings = await embedNew({ limit: EMBED_LIMIT, signal: AbortSignal.timeout(EMBED_MS), log: console.error })
    .catch((err) => ({ error: err.message }));
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`cron embed: ${JSON.stringify(embeddings)} in ${seconds}s`);
  return Response.json({ data: { ...embeddings, seconds } }, { headers: { "Cache-Control": "no-store" } });
}
