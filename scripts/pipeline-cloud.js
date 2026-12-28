// The whole production pass with the agent that started it as the judge: the
// same as `npm run pipeline:local` (pipeline/pass.js), its calls answered through
// a file mailbox (SQRAP_JUDGE_BACKEND=agent, pipeline/judge/agent.js). Run it in
// the background and answer with `npm run agent:judge`. It needs the production
// database and Blob keys, so the Fredrin Cloud automation does not use it: that
// one scores through the operator API (scripts/agent-score.js, README "Run it on
// Fredrin Cloud").
//
// Usage: npm run pipeline:cloud -- [--limit 8] [--max-calls 60] [--concurrency 2]
//        [--subpages 3] [--no-discover] [--no-embed] [--allow-local-shots]
// Sites already captured go first; new ones are discovered and captured only
// when fewer than --limit are waiting for the judge. --max-calls counts the
// requests the agent gets: once reached no further site is claimed (a site in
// progress is finished, so a run can go a little over).
// Exits 0 when the run ended normally, also when the agent stopped answering
// (its sites are back in the queue). Exits 1 before claiming anything when
// DATABASE_URL or BLOB_READ_WRITE_TOKEN is missing, or when the run crashed.
import "./env.js";
import { parseArgs } from "node:util";

process.env.SQRAP_JUDGE_BACKEND = "agent";

const USAGE = "usage: npm run pipeline:cloud -- [--limit N] [--max-calls N] [--concurrency C] [--subpages N] [--no-discover] [--no-embed] [--allow-local-shots]";
const EMBED_MS = 5 * 60 * 1000;

const fail = (message, code = 1) => {
  console.error(message);
  process.exit(code);
};
let values;
try {
  ({ values } = parseArgs({
    options: {
      limit: { type: "string", default: "8" },
      "max-calls": { type: "string", default: "60" },
      concurrency: { type: "string", default: "2" },
      subpages: { type: "string", default: "3" },
      "no-discover": { type: "boolean", default: false },
      "no-embed": { type: "boolean", default: false },
      // Tests only: keep captures on this machine's disk.
      "allow-local-shots": { type: "boolean", default: false },
    },
  }));
} catch (err) {
  fail(`${err.message}\n${USAGE}`, 2);
}
const count = (flag, min) => {
  const n = Number(values[flag]);
  if (!Number.isInteger(n) || n < min) fail(`--${flag} must be a whole number >= ${min}\n${USAGE}`, 2);
  return n;
};
const limit = count("limit", 1);
const maxCalls = count("max-calls", 1);
const concurrency = count("concurrency", 1);

// Before anything is claimed. Without the Blob token lib/shots.js would write
// captures to this machine's disk, which is thrown away with the machine.
const missing = ["DATABASE_URL", "BLOB_READ_WRITE_TOKEN"]
  .filter((k) => !process.env[k] && !(k === "BLOB_READ_WRITE_TOKEN" && values["allow-local-shots"]));
if (missing.length) fail(`pipeline:cloud: ${missing.join(" and ")} not set; nothing was claimed`);
if (!process.env.BLOB_READ_WRITE_TOKEN) console.log("warning: --allow-local-shots: captures stay on this machine's disk (tests only, never with the production database)");

const { abandonRequests, agentIsGone, agentRequests, finishMailbox, noMoreRequests, openMailbox } = await import("../pipeline/judge/agent.js");
let waiting;
try {
  openMailbox();
  waiting = Number((await (await import("../lib/db.js")).queueCounts()).judge);
} catch (err) {
  fail(`pipeline:cloud: ${err.message || err.code}; nothing was claimed`);
}
const captureNew = waiting < limit;
console.log(`${waiting} captured sites wait for the judge${captureNew ? "; new sites are captured too" : ", so no new ones are captured in this run"}`);

const { runPass } = await import("../pipeline/pass.js");
const code = await runPass({
  name: "pipeline:cloud",
  options: {
    discover: captureNew && !values["no-discover"], discoverLimit: 50, discoverMs: 3 * 60 * 1000,
    limit, concurrency,
    // callsLeft below ends the run by what the agent really got. runPipeline's own
    // budget reserves 3 calls a site, so leave it room to never be the one that stops.
    maxJudge: maxCalls + 3 * concurrency,
    subpages: count("subpages", 1), retryFailed: true, captureNew,
  },
  embed: !values["no-embed"], embedMs: EMBED_MS,
  callsLeft: () => (agentIsGone() ? 0 : Math.max(0, maxCalls - agentRequests())),
  onInterrupt: () => abandonRequests("the run was interrupted"),
  onAiDone: noMoreRequests,
  onSummary: (text) => finishMailbox(`${text}\n  AI calls   ${agentRequests()} handed to the agent`),
});
process.exit(code);
