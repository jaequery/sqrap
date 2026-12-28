import { operatorRoute } from "../../../../../../lib/operator";
import { runOf } from "../../../../../../lib/operator-leases";
import { releaseWork } from "../../../../../../lib/operator-work";

export const dynamic = "force-dynamic";

// Gives a claimed item back: its site returns to the queue at once.
export const POST = operatorRoute(async (request, { params }) => releaseWork({ id: (await params).id, run: runOf(request) }));
