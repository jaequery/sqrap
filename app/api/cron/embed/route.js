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

// Off unless SQRAP_CRON_PIPELINE=1: production processing runs on the owner's
// machine (`npm run pipeline:local` from a Fredrin Automation), and vercel.json
// no longer schedules this route. To turn it back on, set the variable and
// restore its entry under "crons" (and "functions" memory) in vercel.json.
const cronDisabled = () => Response.json(
  { error: { code: "disabled", message: "The Vercel embed cron is disabled; processing runs locally via `npm run pipeline:local`. Set SQRAP_CRON_PIPELINE=1 to turn it back on." } },
  { status: 410, headers: { "Cache-Control": "no-store" } },
);

// Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`.
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Not found", { status: 404 });
  }
  if (process.env.SQRAP_CRON_PIPELINE !== "1") return cronDisabled();
  const started = Date.now();
  const embeddings = await embedNew({ limit: EMBED_LIMIT, signal: AbortSignal.timeout(EMBED_MS), log: console.error })
    .catch((err) => ({ error: err.message }));
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`cron embed: ${JSON.stringify(embeddings)} in ${seconds}s`);
  return Response.json({ data: { ...embeddings, seconds } }, { headers: { "Cache-Control": "no-store" } });
}
