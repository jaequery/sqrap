// Discovers, captures, judges and tags sites in one resumable run.
// Usage: npm run pipeline -- [--discover] [--sources galleries,search] [--limit 25]
//        [--concurrency 3] [--max-judge 100] [--recapture-older-than 90d]
//        [--retry-failed] [--prune-rejected] [--watch 6h] [--dry-run]
//        [--domains a.com,b.com | --file seeds.txt] [--headed] [--channel chrome]
//        [--judge api|claude-code|agent]
// --judge claude-code judges, styles and tags through the local `claude` CLI
// (your Claude Code login) instead of the API; same as SQRAP_JUDGE_BACKEND.
// --judge agent leaves the answers to you: see scripts/agent-judge.js.
// --domains/--file seed the listed sites (manual), re-queue failed ones and work
// on those only; with --headed and --channel chrome that is the desktop run for
// sites that block datacenter browsers (README "Capture sites that block datacenter browsers").
// Ctrl-C once stops claiming and lets in-flight sites finish; twice quits now.
import "./env.js";
import { parseArgs } from "node:util";
import { setChannel, setHeaded, setOwnSignals } from "../pipeline/browser.js";
import { closeBrowser } from "../pipeline/capture.js";
import { SOURCES } from "../pipeline/discover/index.js";
import { readSeedFile } from "../pipeline/discover/seeds.js";
import { JUDGE_BACKENDS } from "../pipeline/judge/index.js";
import { DEFAULTS, parseDuration, runPipeline } from "../pipeline/run.js";

const USAGE = "usage: npm run pipeline -- [--discover] [--sources galleries,search] [--limit N] [--concurrency C] [--max-judge N] [--recapture-older-than 90d] [--retry-failed] [--prune-rejected] [--watch 6h] [--dry-run] [--domains a.com,b.com | --file seeds.txt] [--headed] [--channel chrome] [--judge api|claude-code|agent]";

let values;
try {
  ({ values } = parseArgs({
    options: {
      discover: { type: "boolean", default: false },
      sources: { type: "string", default: DEFAULTS.sources.join(",") },
      "discover-limit": { type: "string", default: String(DEFAULTS.discoverLimit) },
      limit: { type: "string", default: String(DEFAULTS.limit) },
      concurrency: { type: "string", default: String(DEFAULTS.concurrency) },
      "max-judge": { type: "string", default: String(DEFAULTS.maxJudge) },
      "recapture-older-than": { type: "string" },
      "retry-failed": { type: "boolean", default: false },
      "prune-rejected": { type: "boolean", default: false },
      watch: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      domains: { type: "string" },
      file: { type: "string" },
      headed: { type: "boolean", default: false },
      channel: { type: "string" },
      judge: { type: "string" },
    },
  }));
} catch (err) {
  console.error(`${err.message}\n${USAGE}`);
  process.exit(2);
}

const fail = (msg) => {
  console.error(`${msg}\n${USAGE}`);
  process.exit(2);
};
const count = (flag, min) => {
  const n = Number(values[flag]);
  if (!Number.isInteger(n) || n < min) fail(`--${flag} must be a whole number >= ${min}`);
  return n;
};

const sources = values.sources.split(",").map((s) => s.trim()).filter(Boolean);
const unknown = sources.filter((s) => !SOURCES.includes(s));
if (unknown.length) fail(`unknown --sources ${unknown.join(", ")} (use ${SOURCES.join(", ")})`);

let domains = null;
if (values.domains !== undefined || values.file !== undefined) {
  domains = (values.domains ?? "").split(",").map((d) => d.trim()).filter(Boolean);
  if (values.file) {
    try {
      domains.push(...readSeedFile(values.file));
    } catch (err) {
      fail(`cannot read --file ${values.file}: ${err.message}`);
    }
  }
  if (!domains.length) fail("--domains/--file list no sites");
  if (values.discover) fail("--discover cannot be combined with --domains/--file");
}
// Playwright's own Chromium, or an installed browser by channel name.
const CHANNELS = ["chrome", "chrome-beta", "msedge"];
if (values.channel !== undefined && !CHANNELS.includes(values.channel)) fail(`unknown --channel ${values.channel} (use ${CHANNELS.join(", ")})`);

if (values.judge !== undefined) {
  if (!JUDGE_BACKENDS.includes(values.judge)) fail(`unknown --judge ${values.judge} (use ${JUDGE_BACKENDS.join(", ")})`);
  process.env.SQRAP_JUDGE_BACKEND = values.judge;
}

const recapture = values["recapture-older-than"];
const watch = values.watch;
const options = {
  discover: values.discover,
  sources,
  discoverLimit: count("discover-limit", 1),
  limit: count("limit", 1),
  concurrency: count("concurrency", 1),
  maxJudge: count("max-judge", 0),
  recaptureOlderThan: recapture ? parseDuration(recapture) ?? fail(`bad --recapture-older-than ${recapture} (e.g. 90d)`) : null,
  retryFailed: values["retry-failed"],
  pruneRejected: values["prune-rejected"],
  dryRun: values["dry-run"],
  domains,
};
const interval = watch ? parseDuration(watch) ?? fail(`bad --watch ${watch} (e.g. 6h)`) : null;

// The pipeline closes the browser itself, after in-flight sites finish.
setOwnSignals(true);
setHeaded(values.headed);
setChannel(values.channel);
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

let code = 0;
try {
  do {
    await runPipeline(options, { signal: controller.signal });
    if (!interval || controller.signal.aborted || options.dryRun) break;
    console.log(`next run at ${new Date(Date.now() + interval).toLocaleString()} (Ctrl-C to stop)`);
    await new Promise((resolve) => {
      const t = setTimeout(resolve, interval);
      controller.signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
    });
  } while (!controller.signal.aborted);
} catch (err) {
  console.error(`pipeline failed: ${err.stack || err.message}`);
  code = 1;
} finally {
  await closeBrowser();
}
process.exit(code);
