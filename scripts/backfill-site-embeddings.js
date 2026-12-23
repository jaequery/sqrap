// Embeds the text of public sites that have no site text vector yet, whose
// text changed since it was made, or whose vector is of another model
// (pipeline/embed-sites.js), for find_designs. The model (BGE small,
// lib/text-embed.js) runs on this machine: no key, no cost. After a model
// change (TEXT_EMBED_MODEL in lib/embed-model.js) every site is pending, so
// this is the one-time re-embed: `npm run embed:sites -- --yes`.
//
// Without --yes it is a dry run: it embeds up to 50 pending sites without
// storing them and prints how long they took. With --yes it embeds everything
// pending. State is in the database, so it is safe to stop and run again.
// Usage: npm run embed:sites [-- --yes] [--batch 48] [--limit N]
import "./env.js";
import { parseArgs } from "node:util";
import { all } from "../lib/db.js";
import { TEXT_EMBED_MODEL } from "../lib/embeddings.js";
import { countPendingSites, embedSites, pendingSites, SITE_BATCH, sweepStaleSites } from "../pipeline/embed-sites.js";

const SAMPLE = 50;
const { values } = parseArgs({
  options: { yes: { type: "boolean", default: false }, batch: { type: "string", default: String(SITE_BATCH) }, limit: { type: "string" } },
});
const batch = Math.min(SITE_BATCH, Math.max(1, Number.parseInt(values.batch, 10) || SITE_BATCH));
const limit = values.limit ? Math.max(1, Number.parseInt(values.limit, 10) || 1) : Infinity;

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set (run `vercel env pull`, or put it in .env.local)");
  process.exit(1);
}

const pending = await countPendingSites();
const stale = await all("SELECT model, count(*) AS n FROM site_embeddings WHERE model <> @model GROUP BY model ORDER BY model", { model: TEXT_EMBED_MODEL });
console.log(`model: ${TEXT_EMBED_MODEL}`);
console.log(`pending: ${pending} sites${stale.length ? ` (stale vectors of ${stale.map((r) => `${r.model}: ${r.n}`).join(", ")})` : ""}`);

if (!values.yes) {
  const rows = await pendingSites(SAMPLE);
  if (!rows.length) {
    console.log("dry run: no pending sites to sample");
    process.exit(0);
  }
  const started = Date.now();
  const r = await embedSites(rows, { dryRun: true, log: console.log });
  const seconds = (Date.now() - started) / 1000;
  console.log(`dry run: embedded ${r.embedded} of ${rows.length} sites (not stored) in ${seconds.toFixed(1)}s (model load included), ${r.failed} failed, ${r.skipped} skipped`);
  console.log("Run again with --yes to embed them all.");
  process.exit((r.failed || r.skipped) && !r.embedded ? 1 : 0);
}

const swept = await sweepStaleSites();
if (swept) console.log(`removed ${swept} vectors of sites no longer public`);
const started = Date.now();
const failed = new Set();
let refused = 0;
let skipped = 0;
let left = limit;
let done = 0;
let embedded = 0;
while (left > 0) {
  const rows = await pendingSites(Math.min(batch, left), failed);
  if (!rows.length) break;
  const r = await embedSites(rows, { log: console.error });
  r.failedIds.forEach((id) => failed.add(id));
  refused += r.failed;
  skipped += r.skipped;
  embedded += r.embedded;
  done += rows.length;
  left -= rows.length;
  console.log(`  sites: ${done}/${pending} done, ${embedded} embedded, ${refused} failed, ${skipped} skipped`);
}
console.log(`done: ${embedded} embedded in ${((Date.now() - started) / 1000).toFixed(1)}s${refused ? `, ${refused} refused (retried on later runs, up to 3 attempts)` : ""}${skipped ? `, ${skipped} skipped (run again)` : ""}`);
if (failed.size) process.exitCode = 1;
