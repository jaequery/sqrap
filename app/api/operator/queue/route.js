import { operatorRoute } from "../../../../lib/operator";
import { workQueue } from "../../../../lib/operator-work";

export const dynamic = "force-dynamic";

// How many sites wait: { waiting: { capture, judge, finish }, statuses:
// { <status>: n }, scoring: { judge, home, pages }, capturing: { capture,
// finish }, embedding: { sections, screens, sites } } (lib/operator-work.js).
export const GET = operatorRoute(() => workQueue());
