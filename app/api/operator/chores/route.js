import { operatorRoute } from "../../../../lib/operator";
import { runChores } from "../../../../lib/operator-chores";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The upkeep a pipeline run starts with (lib/operator-chores.js): frees sites
// of dead runs, deletes unused uploads, retries CDN purges. Safe to repeat.
export const POST = operatorRoute(() => runChores());
