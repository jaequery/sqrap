// What a pipeline run with a database does before it starts, for a run that
// has none (POST /api/operator/chores). Server only.
import { recordEvent, resetStaleClaims } from "./db.js";
import { snapshotAgentUsage } from "./agent-quota.js";
import { sweepUploads } from "./operator-capture.js";
import { purgeSiteShots, retryPendingPurges } from "./shots.js";
import { sweepStale } from "../pipeline/embed.js";
import { sweepStaleSites } from "../pipeline/embed-sites.js";

const STALE_MS = 30 * 60 * 1000; // as in pipeline/run.js

async function releaseDeadClaims() {
  const rows = await resetStaleClaims(new Date(Date.now() - STALE_MS).toISOString());
  for (const r of rows.filter((x) => x.last_error === "crashed")) {
    await recordEvent(r.id, "capture_failed", { code: "crashed", message: "the run died while capturing this site 3 times" });
    if (r.status === "failed" && r.approved_at) await purgeSiteShots(r.id);
  }
  return rows.length;
}

const CHORES = {
  released: releaseDeadClaims,
  uploadsRemoved: sweepUploads,
  purges: () => retryPendingPurges({ limit: 64, ms: 15 * 1000 }),
  staleVectors: async () => (await sweepStale()) + (await sweepStaleSites()),
  usage: async () => { await snapshotAgentUsage(); return true; },
};

// Runs every chore; one that fails is reported as { error } and does not stop
// the others.
export async function runChores() {
  const out = {};
  for (const [name, chore] of Object.entries(CHORES)) {
    out[name] = await chore().catch((err) => {
      console.error(`operator chores: ${name}: ${err.message}`);
      return { error: "failed; see the server log" };
    });
  }
  return out;
}
