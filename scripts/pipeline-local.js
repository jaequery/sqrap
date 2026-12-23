// The production pipeline, run on the owner's machine (a Fredrin Automation
// runs it on an interval): one bounded, unattended pass of discover → capture →
// judge → styles → subpages → tags, then the style and imagery backlog, the
// SigLIP image embeddings and the site text vectors for find_designs (BGE
// small, lib/text-embed.js), with the judge going through the local, logged-in
// `claude` CLI (SQRAP_JUDGE_BACKEND=claude-code: the Claude Code subscription,
// cost 0, nothing counted towards ai_spend).
//
// Usage: npm run pipeline:local -- [--limit 30] [--max-judge 50] [--concurrency 2]
//        [--no-discover] [--no-embed]
// Exits 0 when the run ended normally: queue empty, --limit reached, or the
// Claude Code usage limit hit (remaining sites stay queued for the next run).
// Exits 1 when DATABASE_URL is unset, `claude` is missing or not logged in, or
// the run crashed (one line; DEBUG=1 adds the stack).
// Ctrl-C once stops claiming and lets in-flight sites finish; twice quits now.
import "./env.js";
import { parseArgs } from "node:util";

process.env.SQRAP_JUDGE_BACKEND = "claude-code";

const { claudeCodeVersion } = await import("../pipeline/judge/claude-code.js");

const USAGE = "usage: npm run pipeline:local -- [--limit N] [--max-judge N] [--concurrency C] [--no-discover] [--no-embed]";
const STYLE_LIMIT = 10;
const IMAGERY_LIMIT = 20;
const EMBED_LIMIT = 2000;
const EMBED_MS = 15 * 60 * 1000;
const SITE_EMBED_LIMIT = 500;
const SITE_EMBED_MS = 5 * 60 * 1000;

let values;
try {
  ({ values } = parseArgs({
    options: {
      limit: { type: "string", default: "30" },
      "max-judge": { type: "string", default: "50" },
      concurrency: { type: "string", default: "2" },
      "no-discover": { type: "boolean", default: false },
      "no-embed": { type: "boolean", default: false },
    },
  }));
} catch (err) {
  console.error(`${err.message}\n${USAGE}`);
  process.exit(2);
}
const count = (flag, min) => {
  const n = Number(values[flag]);
  if (!Number.isInteger(n) || n < min) {
    console.error(`--${flag} must be a whole number >= ${min}\n${USAGE}`);
    process.exit(2);
  }
  return n;
};
const options = {
  discover: !values["no-discover"], discoverLimit: 50, discoverMs: 3 * 60 * 1000,
  limit: count("limit", 1), concurrency: count("concurrency", 1), maxJudge: count("max-judge", 0),
  subpages: 8, retryFailed: true,
};

// Before anything is claimed: no `claude` or no database, no run.
try {
  console.log(`judge: Claude Code ${await claudeCodeVersion()}`);
} catch (err) {
  console.error(`pipeline:local: ${err.message}`);
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("pipeline:local: DATABASE_URL is not set (run `vercel env pull`, or put it in .env.local)");
  process.exit(1);
}

// Loaded after the preflight, so a machine without `claude` gets one clear line.
const { setOwnSignals } = await import("../pipeline/browser.js");
const { closeBrowser } = await import("../pipeline/capture.js");
const { imageryNew, styleNew } = await import("../pipeline/judge/index.js");
const { runPipeline } = await import("../pipeline/run.js");
const { embedNew } = await import("../pipeline/embed.js");
const { embedSitesNew } = await import("../pipeline/embed-sites.js");
const { queueCounts } = await import("../lib/db.js");
const { retryPendingPurges } = await import("../lib/shots.js");
const { snapshotAgentUsage } = await import("../lib/agent-quota.js");

// The pipeline closes the browser itself, after in-flight sites finish.
setOwnSignals(true);
const controller = new AbortController();
let signals = 0;
const onSignal = async (name) => {
  if (++signals === 1) {
    console.log(`\n${name}: finishing in-flight sites, then stopping (again to quit now)`);
    controller.abort();
    return;
  }
  console.log(`\n${name}: quitting now; claimed sites are released by the next run after 30 minutes`);
  await closeBrowser();
  process.exit(130);
};
process.on("SIGINT", () => onSignal("SIGINT"));
process.on("SIGTERM", () => onSignal("SIGTERM"));

// A step that must not end the run: logs and returns { error } instead.
const step = async (name, fn) => {
  try {
    return await fn();
  } catch (err) {
    console.error(`${name} failed: ${err.message}`);
    return { error: err.message };
  }
};

let code = 0;
try {
  // CDN purges that could not run where a site left public view (no-op without VERCEL_PURGE_TOKEN).
  await step("purges", () => retryPendingPurges({ limit: 64, ms: 15 * 1000 }));
  // Agent API usage (Redis) into agent_usage_weekly, as the cron did.
  await step("agent usage snapshot", () => snapshotAgentUsage());

  const totals = await runPipeline(options, { signal: controller.signal });
  const refused = totals.judgeRefused;
  const aiOn = !refused && !controller.signal.aborted;

  // The style and imagery backlog (sites approved before those existed, or
  // whose call failed in their own run), a few per run.
  const styles = aiOn ? await step("styles", () => styleNew({ limit: STYLE_LIMIT, signal: controller.signal, log: console.log })) : { skipped: true };
  const imagery = aiOn ? await step("imagery", () => imageryNew({ limit: IMAGERY_LIMIT, signal: controller.signal, log: console.log })) : { skipped: true };
  // SigLIP image vectors for find_similar and More like this, on this machine's CPU.
  const embeddings = !values["no-embed"] && !controller.signal.aborted
    ? await step("embeddings", () => embedNew({ limit: EMBED_LIMIT, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(EMBED_MS)]), log: console.error }))
    : { skipped: true };
  // Site text vectors for find_designs: new sites, and sites whose text changed
  // (a new page, styles) or whose vector is of an older model.
  const siteText = !values["no-embed"] && !controller.signal.aborted
    ? await step("site text embeddings", () => embedSitesNew({ limit: SITE_EMBED_LIMIT, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(SITE_EMBED_MS)]), log: console.error }))
    : { skipped: true };

  const q = await step("queue counts", () => queueCounts());
  const n = (v) => (v == null ? "?" : Number(v));
  console.log([
    "",
    "pipeline:local summary",
    `  captured   ${totals.captured}`,
    `  judged     ${totals.judged} (${totals.approved} published, ${totals.rejected} rejected, ${totals.failed} failed${totals.judgeErrors ? `, ${totals.judgeErrors} errors` : ""})`,
    `  tagged     ${totals.tagged}, styled ${totals.styled + (styles.styled ?? 0)}, imagery ${imagery.labeled ?? 0}`,
    `  embedded   ${embeddings.embedded ?? 0} images${embeddings.error ? ` (error: ${embeddings.error})` : ""}, ${siteText.embedded ?? 0} site texts${siteText.error ? ` (error: ${siteText.error})` : ""}`,
    `  in queue   ${n(q.capture)} to capture, ${n(q.judge)} to judge, ${n(q.finish)} approved to finish`,
    `  stopped    ${refused === "usage_limit" ? "Claude Code usage limit (the rest waits for the next run)" : refused ? `judge refused (${refused})` : totals.stopped}`,
  ].join("\n"));
  // A usage limit is a normal end; a refused login needs the owner.
  if (refused && refused !== "usage_limit") {
    console.error("pipeline:local: the judge was refused; check `claude` is logged in on this machine (run `claude`, then /login)");
    code = 1;
  }
} catch (err) {
  console.error(`pipeline:local failed: ${err.message}`);
  if (process.env.DEBUG) console.error(err.stack);
  code = 1;
} finally {
  await closeBrowser();
}
process.exit(code);
