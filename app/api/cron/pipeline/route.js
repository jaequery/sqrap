import { snapshotAgentUsage } from "../../../../lib/agent-quota";
import { addAiSpend, aiSpendToday, judgeHealth, lastEvent, queueCounts, recordEvent } from "../../../../lib/db";
import { embeddingsEnabled } from "../../../../lib/embeddings";
import { retryPendingPurges } from "../../../../lib/shots";
import { embedSitesNew } from "../../../../pipeline/embed-sites";
import { imageryNew, judgeEnabled, styleNew } from "../../../../pipeline/judge/index";
import { runPipeline } from "../../../../pipeline/run";
import { ACCELERATORS } from "../../../../lib/taxonomy";
import { SYNC_PROGRAMS } from "../../../../pipeline/accelerators/index";
import { syncProgram } from "../../../../pipeline/accelerators/sync";

export const dynamic = "force-dynamic";
// Pro plan ceiling. A run stops claiming at CLAIM_DEADLINE_MS after the request
// started (purges, embeddings, styles, imagery and accelerators come first and can take
// up to ~4 minutes), so an in-flight site (home, judge, subpages, tags:
// several minutes on a function's CPU) can finish before the hard limit. A site
// cut off anyway is reset by a later run.
export const maxDuration = 800;
// 350 s left after the last claim: two sites at once on a small CPU, and a site
// killed by the limit counts as a crash attempt (3 of them fail it for good).
const CLAIM_DEADLINE_MS = 450 * 1000;
const SITE_EMBED_LIMIT = 96;
const SITE_EMBED_MS = 20 * 1000;
const STYLE_LIMIT = 8;
const STYLE_MS = 60 * 1000;
// Imagery labels for pages tagged before the tag call returned them: one
// Haiku call per page (a fraction of a cent), a few per run.
const IMAGERY_LIMIT = 12;
const IMAGERY_MS = 45 * 1000;
// Accelerator badges: each program at most once a day, ACCEL_PROGRAM_MS each
// and ACCEL_MS for all of them per run.
const ACCEL_MS = 75 * 1000;
const ACCEL_PROGRAM_MS = 45 * 1000;
const ACCEL_MIN_MS = 10 * 1000;
const ACCEL_EVERY_MS = 24 * 60 * 60 * 1000;
// Backlog mode while at least this many sites wait for their home capture
// (a big import): every cron tick runs, longer and two sites at a time, and
// gallery discovery waits.
// Below it, a tick runs only if the last run started NORMAL_EVERY_MS ago, so
// vercel.json's 5-minute schedule keeps the usual 30-minute pace.
const BACKLOG_AT = 100;
// Claude spend per UTC day (judge on Sonnet, styles, tags and imagery on Haiku), in USD.
// Once reached, runs skip styling and the pipeline until the next day, so a
// big capture backlog drains at a known cost. SQRAP_AI_DAILY_USD overrides it.
const AI_DAILY_USD = () => {
  const n = Number(process.env.SQRAP_AI_DAILY_USD);
  return Number.isFinite(n) && n >= 0 ? n : 10;
};
const NORMAL_EVERY_MS = 28 * 60 * 1000;

// Each run: pull a few new sites from the galleries (time-boxed, so a slow
// gallery cannot eat the run), then take a few sites through capture → judge →
// style → subpages → tags. Fewer subpages than a local run keep an approved
// site within one run. Claims are atomic, so a run that overlaps another (or a
// local `npm run pipeline`) never doubles up.
//
// normal: one site at a time (a function has no GPU and little CPU, so a page
// takes about a minute), claiming for 5 minutes. backlog: also one at a time,
// claiming until the deadline. Not two: each capture holds full-page
// screenshots (2880 px wide at 2x) and their decoded pixels next to Chromium in
// the function's 3 GB, two at once were killed for running out of memory
// several times an hour, and a kill counts as a crash attempt on every site in
// flight. Failed sites are re-queued only in
// normal mode: at a run every 5 minutes a briefly unreachable site would spend
// its 3 attempts within a quarter of an hour.
const RUN = {
  discover: true, discoverLimit: 15, discoverMs: 90 * 1000,
  subpages: 4,
};
const MODES = {
  normal: { limit: 6, concurrency: 1, maxJudge: 18, retryFailed: true, claimMs: 300 * 1000 },
  // One site at a time: two Chromium captures at once ran the function out of memory.
  backlog: { limit: 16, concurrency: 1, maxJudge: 48, retryFailed: false, claimMs: Infinity },
};

// A run in progress in this instance. Fluid compute can hand an overlapping
// invocation to the same instance; two runs there would share one browser
// (each closes it when done) and one memory limit, so the later one waits for
// the next tick. A start time rather than a flag, so a run the platform cut
// off at maxDuration without ending its promise stops blocking the instance.
let runningSince = 0;

// Off unless SQRAP_CRON_PIPELINE=1: production processing runs on the owner's
// machine (`npm run pipeline:local` from a Fredrin Automation), and vercel.json
// no longer schedules this route. To turn it back on, set the variable and
// restore its entry under "crons" (and "functions" memory) in vercel.json.
const cronDisabled = () => Response.json(
  { error: { code: "disabled", message: "The Vercel pipeline cron is disabled; processing runs locally via `npm run pipeline:local`. Set SQRAP_CRON_PIPELINE=1 to turn it back on." } },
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
  const noStore = { headers: { "Cache-Control": "no-store" } };
  if (started - runningSince < maxDuration * 1000) return Response.json({ data: { skipped: "a run is still going in this instance" } }, noStore);
  runningSince = started;
  try {
    // A run captures far fewer sites than discovery can add, so discovery waits
    // while the capture queue is long and the run's time goes to capturing.
    const queued = Number((await queueCounts()).capture);
    const mode = queued >= BACKLOG_AT ? "backlog" : "normal";
    if (mode === "normal") {
      const last = await lastEvent("cron_pipeline");
      if (last && started - Date.parse(last.at) < NORMAL_EVERY_MS) {
        return Response.json({ data: { mode, queued, skipped: `last run started at ${last.at}` } }, noStore);
      }
    }
    const spent = await aiSpendToday();
    if (spent >= AI_DAILY_USD()) {
      return Response.json({ data: { mode, queued, skipped: `AI budget for today used: $${spent.toFixed(2)} of $${AI_DAILY_USD()}` } }, noStore);
    }
    await recordEvent(null, "cron_pipeline", { mode, queued });
    return Response.json({ data: await cronRun(started, mode, queued) }, noStore);
  } finally {
    runningSince = 0;
  }
}

async function cronRun(started, mode, queued) {
  // CDN purges that could not run where the site left public view (local
  // admin or pipeline without VERCEL_PURGE_TOKEN): a few seconds at most.
  const purges = await retryPendingPurges({ limit: 64, ms: 15 * 1000 }).catch((err) => ({ error: err.message }));
  // Agent API usage (Redis) into agent_usage_weekly: the running and the previous week.
  const agentUsage = await snapshotAgentUsage().catch((err) => ({ error: err.message }));
  // Image embeddings run in their own cron function (/api/cron/embed): SigLIP
  // next to two Chromium captures ran this one out of memory.
  // Site text vectors for find_designs: new sites, and sites whose text changed
  // (a new page, styles). Text is cheap and fast, so a short box suffices.
  const siteEmbeddings = embeddingsEnabled()
    ? await embedSitesNew({ limit: SITE_EMBED_LIMIT, signal: AbortSignal.timeout(SITE_EMBED_MS), log: console.error }).catch((err) => ({ error: err.message }))
    : { skipped: "no AI Gateway credentials" };
  // Styles for sites approved before styling existed, or whose style call
  // failed in their own run: a few per run, time-boxed like the embeddings.
  const styles = judgeEnabled()
    ? await styleNew({ limit: STYLE_LIMIT, signal: AbortSignal.timeout(STYLE_MS), log: console.error }).catch((err) => ({ error: err.message }))
    : { skipped: "no AI credentials" };
  // Image treatment and hero of pages tagged before imagery existed.
  const imagery = judgeEnabled()
    ? await imageryNew({ limit: IMAGERY_LIMIT, signal: AbortSignal.timeout(IMAGERY_MS), log: console.error }).catch((err) => ({ error: err.message }))
    : { skipped: "no AI credentials" };
  const accelerators = await acceleratorsDaily();
  const { claimMs, ...batch } = MODES[mode];
  const claimFor = Math.max(0, Math.min(claimMs, started + CLAIM_DEADLINE_MS - Date.now()));
  const discover = mode === "normal";
  const totals = await runPipeline({ ...RUN, ...batch, discover, mode }, { signal: AbortSignal.timeout(claimFor) });
  await addAiSpend((totals.cost || 0) + (styles.cost || 0) + (imagery.cost || 0)).catch((err) => console.error(`could not record AI spend: ${err.message}`));
  const judge = await judgeStatus();
  console.log(`cron pipeline (${mode}, ${queued} queued): claimed ${totals.claimed}, captured ${totals.captured}, approved ${totals.approved} in ${Math.round((Date.now() - started) / 1000)}s`);
  return { mode, queued, discoverSkipped: !discover, ...totals, judge, purges, agentUsage, siteEmbeddings, styles, imagery, accelerators };
}

// The judge's health after the run. Without AI credentials the judge is off,
// not stalled. A stall logs one loud line, so a judge outage shows up in the
// function logs within hours (search "JUDGE STALLED").
async function judgeStatus() {
  const enabled = judgeEnabled();
  try {
    const health = await judgeHealth();
    const stalled = enabled && health.stalled;
    if (stalled) {
      console.error(`JUDGE STALLED: ${health.waiting} captured, last judged ${health.lastJudgedAt ?? "never"}, last error: ${health.lastError ?? "none"}`);
    }
    return { enabled, ...health, stalled };
  } catch (err) {
    return { enabled, error: err.message };
  }
}

// Accelerator badges and the accel= filter (pipeline/accelerators/sync.js).
// Each program syncs at most once a day: a complete sync leaves an
// `accelerator_sync:<id>` event. Programs that are due go longest-waiting
// first, each time-boxed, until the run's share is spent; the rest wait for a
// later run, and so does a program whose company pages are not all read yet
// (it resumes from its cache). A failure never clears stored badges.
async function acceleratorsDaily() {
  const started = Date.now();
  const out = {};
  const due = [];
  for (const { id } of ACCELERATORS) {
    const last = await lastEvent(`accelerator_sync:${id}`).catch(() => null);
    if (last && started - Date.parse(last.at) < ACCEL_EVERY_MS) out[id] = { skipped: `synced at ${last.at}` };
    else due.push({ id, at: last ? Date.parse(last.at) : 0 });
  }
  due.sort((a, b) => a.at - b.at);
  for (const { id } of due) {
    const program = SYNC_PROGRAMS.find((p) => p.name === id);
    const left = ACCEL_MS - (Date.now() - started);
    if (!program || left < ACCEL_MIN_MS) { out[id] = { skipped: program ? "no time left in this run" : "no fetcher" }; continue; }
    try {
      const result = await syncProgram(program, { signal: AbortSignal.timeout(Math.min(ACCEL_PROGRAM_MS, left)), log: console.error });
      if (!result.pending) await recordEvent(null, `accelerator_sync:${id}`, result);
      out[id] = result;
    } catch (err) {
      console.error(`[${id}] accelerator sync failed: ${err.message}`);
      out[id] = { error: err.message };
    }
  }
  return out;
}
