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
const { runPass } = await import("../pipeline/pass.js");
process.exit(await runPass({
  name: "pipeline:local", options, embed: !values["no-embed"],
  refusedHelp: "check `claude` is logged in on this machine (run `claude`, then /login)",
}));
