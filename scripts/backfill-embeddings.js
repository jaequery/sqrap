// Embeds the sections and home-page screens of public sites that have no image
// embedding yet, or one from another model (pipeline/embed.js), for
// find_similar. SigLIP runs on this machine's CPU: no API key, no cost; the
// first run downloads its weights (~180 MB).
//
// Without --yes it is a dry run: it embeds 50 pending sections without storing
// them, and prints how long they took and an estimate for everything pending.
// With --yes it embeds everything pending, sections first. State is in the
// database, so it is safe to stop and run again.
// Usage: npm run embed:backfill [-- --yes] [--batch 32] [--limit N]
import "./env.js";
import { parseArgs } from "node:util";
import { countPending, EMBED_KINDS, embedRows, pendingRows } from "../pipeline/embed.js";

const SAMPLE = 50;
const { values } = parseArgs({
  options: { yes: { type: "boolean", default: false }, batch: { type: "string", default: "32" }, limit: { type: "string" } },
});
const batch = Math.max(1, Number.parseInt(values.batch, 10) || 32);
const limit = values.limit ? Math.max(1, Number.parseInt(values.limit, 10) || 1) : Infinity;

const pending = {};
for (const kind of EMBED_KINDS) pending[kind] = await countPending(kind);
const total = pending.sections + pending.screens;
console.log(`pending: ${pending.sections} sections, ${pending.screens} home screens`);

if (!values.yes) {
  const rows = await pendingRows("sections", SAMPLE);
  if (!rows.length) {
    console.log("dry run: no pending sections to sample");
    process.exit(0);
  }
  // The first batch includes loading the model; time the rest.
  await embedRows("sections", rows.slice(0, 1), { dryRun: true, log: console.log });
  const t0 = Date.now();
  const r = await embedRows("sections", rows, { dryRun: true, log: console.log });
  const each = r.embedded ? (Date.now() - t0) / r.embedded / 1000 : 0;
  console.log(`dry run: embedded ${r.embedded} of ${rows.length} sections (not stored), ${r.failed} failed, ${each.toFixed(2)} s each`);
  console.log(`estimated time for ${total} pending items: ${((each * total) / 3600).toFixed(1)} h on this machine (no API cost)`);
  console.log("Run again with --yes to embed them all.");
  process.exit(r.failed && !r.embedded ? 1 : 0);
}

let left = limit;
let errors = 0;
for (const kind of EMBED_KINDS) {
  const failed = new Set();
  let done = 0;
  let embedded = 0;
  while (left > 0) {
    const rows = await pendingRows(kind, Math.min(batch, left), failed);
    if (!rows.length) break;
    const r = await embedRows(kind, rows, { log: console.error });
    r.failedIds.forEach((id) => failed.add(id));
    embedded += r.embedded;
    done += rows.length;
    left -= rows.length;
    console.log(`  ${kind}: ${done}/${pending[kind]} done, ${embedded} embedded, ${failed.size} failed`);
  }
  errors += failed.size;
}
console.log(`done${errors ? `, ${errors} failed (retried on the next run, up to 3 attempts)` : ""}`);
if (errors) process.exitCode = 1;
