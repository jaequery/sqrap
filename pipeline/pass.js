// One bounded, unattended production pass for a machine with the database and
// Blob keys (`npm run pipeline:local`, scripts/pipeline-local.js): purge retries, the pipeline run, the style and
// imagery backlog, both kinds of embeddings, then a summary.
import { queueCounts } from "../lib/db.js";
import { snapshotAgentUsage } from "../lib/agent-quota.js";
import { retryPendingPurges } from "../lib/shots.js";
import { setOwnSignals } from "./browser.js";
import { closeBrowser } from "./capture.js";
import { embedSitesNew } from "./embed-sites.js";
import { embedNew } from "./embed.js";
import { imageryNew, styleNew } from "./judge/index.js";
import { runPipeline } from "./run.js";

const STYLE_LIMIT = 10;
const IMAGERY_LIMIT = 20;
const EMBED_LIMIT = 2000;
const EMBED_MS = 15 * 60 * 1000;
const SITE_EMBED_LIMIT = 500;
const SITE_EMBED_MS = 5 * 60 * 1000;

const STOPPED = {
  usage_limit: "Claude Code usage limit (the rest waits for the next run)",
  agent_gone: "the agent stopped answering (the rest waits for the next run)",
};

// Runs the pass and returns the exit code: 0 for a normal end (also a usage
// limit or an agent that left, whose sites stay queued), 1 when the judge was
// refused or the run crashed.
export async function runPass({ name, options, embed = true, refusedHelp }) {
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
    const embeddings = embed && !controller.signal.aborted
      ? await step("embeddings", () => embedNew({ limit: EMBED_LIMIT, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(EMBED_MS)]), log: console.error }))
      : { skipped: true };
    // Site text vectors for find_designs: new sites, and sites whose text changed
    // (a new page, styles) or whose vector is of an older model.
    const siteText = embed && !controller.signal.aborted
      ? await step("site text embeddings", () => embedSitesNew({ limit: SITE_EMBED_LIMIT, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(SITE_EMBED_MS)]), log: console.error }))
      : { skipped: true };

    const q = await step("queue counts", () => queueCounts());
    const n = (v) => (v == null ? "?" : Number(v));
    console.log([
      "",
      `${name} summary`,
      `  captured   ${totals.captured}`,
      `  judged     ${totals.judged} (${totals.approved} published, ${totals.rejected} rejected, ${totals.failed} failed${totals.judgeErrors ? `, ${totals.judgeErrors} errors` : ""})`,
      `  tagged     ${totals.tagged}, styled ${totals.styled + (styles.styled ?? 0)}, imagery ${imagery.labeled ?? 0}`,
      `  embedded   ${embeddings.embedded ?? 0} images${embeddings.error ? ` (error: ${embeddings.error})` : ""}, ${siteText.embedded ?? 0} site texts${siteText.error ? ` (error: ${siteText.error})` : ""}`,
      `  in queue   ${n(q.capture)} to capture, ${n(q.judge)} to judge, ${n(q.finish)} approved to finish`,
      `  stopped    ${STOPPED[refused] ?? (refused ? `judge refused (${refused})` : totals.stopped)}`,
    ].join("\n"));
    // A usage limit or an absent agent is a normal end; a refused login needs the owner.
    if (refused && !STOPPED[refused]) {
      console.error(`${name}: the judge was refused; ${refusedHelp}`);
      code = 1;
    }
  } catch (err) {
    console.error(`${name} failed: ${err.message}`);
    if (process.env.DEBUG) console.error(err.stack);
    code = 1;
  } finally {
    await closeBrowser();
  }
  return code;
}
