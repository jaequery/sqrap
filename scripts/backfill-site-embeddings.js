// Embeds the text of public sites that have no site text vector yet, or whose
// text changed since it was made (pipeline/embed-sites.js), for find_designs.
//
// Without --yes it is a dry run: it embeds 50 pending sites without storing
// them, and prints what they cost and the estimated cost of everything pending.
// With --yes it embeds everything pending. State is in the database, so it is
// safe to stop and run again.
// Usage: npm run embed:sites [-- --yes] [--batch 48] [--limit N]
import "./env.js";
import { parseArgs } from "node:util";
import { embeddingsEnabled } from "../lib/embeddings.js";
import { countPendingSites, embedSites, pendingSites, SITE_BATCH, sweepStaleSites } from "../pipeline/embed-sites.js";

const SAMPLE = 50;
const { values } = parseArgs({
  options: { yes: { type: "boolean", default: false }, batch: { type: "string", default: String(SITE_BATCH) }, limit: { type: "string" } },
});
const batch = Math.min(SITE_BATCH, Math.max(1, Number.parseInt(values.batch, 10) || SITE_BATCH));
const limit = values.limit ? Math.max(1, Number.parseInt(values.limit, 10) || 1) : Infinity;

if (!embeddingsEnabled()) {
  console.error("No AI Gateway credentials: run `vercel env pull` (OIDC token) or set AI_GATEWAY_API_KEY.");
  process.exit(1);
}

const pending = await countPendingSites();
console.log(`pending: ${pending} sites`);

if (!values.yes) {
  const rows = await pendingSites(SAMPLE);
  if (!rows.length) {
    console.log("dry run: no pending sites to sample");
    process.exit(0);
  }
  const r = await embedSites(rows, { dryRun: true, log: console.log });
  const each = r.embedded ? r.cost / r.embedded : 0;
  console.log(`dry run: embedded ${r.embedded} of ${rows.length} sites (not stored), ${r.failed} failed, ${r.skipped} skipped, cost $${r.cost.toFixed(4)}`);
  console.log(`estimated total for ${pending} pending sites: $${(each * pending).toFixed(4)} ($${each.toFixed(6)} each)`);
  console.log("Run again with --yes to embed them all.");
  process.exit((r.failed || r.skipped) && !r.embedded ? 1 : 0);
}

const swept = await sweepStaleSites();
if (swept) console.log(`removed ${swept} vectors of sites no longer public`);
const failed = new Set();
let refused = 0;
let skipped = 0;
let left = limit;
let done = 0;
let embedded = 0;
let cost = 0;
while (left > 0) {
  const rows = await pendingSites(Math.min(batch, left), failed);
  if (!rows.length) break;
  const r = await embedSites(rows, { log: console.error });
  r.failedIds.forEach((id) => failed.add(id));
  refused += r.failed;
  skipped += r.skipped;
  embedded += r.embedded;
  cost += r.cost;
  done += rows.length;
  left -= rows.length;
  console.log(`  sites: ${done}/${pending} done, ${embedded} embedded, ${refused} failed, ${skipped} skipped, $${cost.toFixed(4)} so far`);
}
console.log(`done: $${cost.toFixed(4)}${refused ? `, ${refused} refused (retried on later runs, up to 3 attempts)` : ""}${skipped ? `, ${skipped} skipped (timeout or outage; run again)` : ""}`);
if (failed.size) process.exitCode = 1;
