import { operatorRoute } from "../../../../lib/operator";
import { workQueue } from "../../../../lib/operator-work";

export const dynamic = "force-dynamic";

// How many sites wait: { waiting: { capture, judge, finish }, statuses:
// { <status>: n }, scoring: { judge, home } } (lib/operator-work.js).
export const GET = operatorRoute(() => workQueue());
