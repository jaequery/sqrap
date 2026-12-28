import { jsonBody } from "../../../../lib/admin";
import { operatorRoute } from "../../../../lib/operator";
import { runOf } from "../../../../lib/operator-leases";
import { claimWork } from "../../../../lib/operator-work";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Operator API (lib/operator.js): Bearer $SQRAP_INGEST_TOKEN, else 404.

// Claims the run's next piece of scoring work (lib/operator-work.js), or
// returns the one it already holds. Header: Sqrap-Run. Body: {} or
// { resume: true } to only go on with a site already begun.
// Returns { work: { id, kind, system, schema, parts, images, … } | null }.
export const POST = operatorRoute(async (request) => {
  const run = runOf(request);
  return claimWork(run, { resume: (await jsonBody(request))?.resume === true });
});
