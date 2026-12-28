import { jsonBody } from "../../../../../lib/admin";
import { operatorRoute } from "../../../../../lib/operator";
import { claimEmbeds } from "../../../../../lib/operator-embed";
import { runOf } from "../../../../../lib/operator-leases";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Claims images or site texts that need a vector (lib/operator-embed.js).
// Header: Sqrap-Run. Body: { kind: "sections" | "screens" | "sites", limit }.
export const POST = operatorRoute(async (request) => claimEmbeds(runOf(request), await jsonBody(request)));
