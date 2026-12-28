import { jsonBody } from "../../../../lib/admin";
import { operatorRoute } from "../../../../lib/operator";
import { claimCapture } from "../../../../lib/operator-capture";
import { runOf } from "../../../../lib/operator-leases";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Operator API (lib/operator.js): Bearer $SQRAP_INGEST_TOKEN, else 404.

// Claims a site to capture (lib/operator-capture.js). Header: Sqrap-Run. Body:
// { key, kinds: ["finish", "capture"] }, `key` a random id per claim.
// Returns { job: { id, kind, site: { id, domain, url }, maxPages, expiresAt } | null }.
export const POST = operatorRoute(async (request) => claimCapture(runOf(request), await jsonBody(request)));
