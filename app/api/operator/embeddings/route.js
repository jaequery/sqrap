import { jsonBody } from "../../../../lib/admin";
import { operatorRoute } from "../../../../lib/operator";
import { storeEmbeds } from "../../../../lib/operator-embed";
import { runOf } from "../../../../lib/operator-leases";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Stores vectors of claimed rows (lib/operator-embed.js). Header: Sqrap-Run.
// Body: { kind, model, items: [{ id, vector } | { id, error }] }.
export const POST = operatorRoute(async (request) => storeEmbeds(runOf(request), await jsonBody(request)));
