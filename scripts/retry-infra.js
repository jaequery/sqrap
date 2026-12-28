// Gives sites that failed because our side broke down (Chromium out of memory,
// crashed tabs, screenshots that timed out) one fresh set of capture attempts,
// through the operator API (lib/infra-retries.js has the rules). Needs only
// SQRAP_INGEST_TOKEN.
//
// Usage: npm run retry:infra -- [--limit 100] [--verbose]           list them by reason; changes nothing
//        npm run retry:infra -- --apply [--limit 100] [--verbose]   do it
// A site is retried this way once, ever. --limit (at most 500) takes the oldest
// failures first. --verbose names every site.
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { ask } from "../pipeline/operator-client.js";

const USAGE = "usage: npm run retry:infra -- [--limit N] [--apply] [--verbose]";
let values;
try {
  ({ values } = parseArgs({ options: { limit: { type: "string", default: "100" }, apply: { type: "boolean", default: false }, verbose: { type: "boolean", default: false } } }));
} catch (err) {
  console.error(`${err.message}\n${USAGE}`);
  process.exit(2);
}
const limit = Number(values.limit);
if (!Number.isInteger(limit) || limit < 1) {
  console.error(`--limit must be a whole number >= 1\n${USAGE}`);
  process.exit(2);
}

try {
  const r = values.apply
    ? await ask(null, "POST", "retries", { apply: true, limit, id: randomUUID() })
    : await ask(null, "GET", `retries?limit=${limit}`);
  const print = (groups) => {
    for (const g of groups) {
      console.log(`  ${String(g.count).padStart(5)}  ${g.reason}${g.what ? ` (${g.what})` : ""}`);
      if (values.verbose) console.log(`         ${g.domains.join(", ")}`);
    }
    if (!groups.length) console.log("      0");
  };
  console.log(`${r.failed} failed sites\n${values.apply ? "retried" : "would be retried"}, by reason:`);
  print(r.retry);
  if (r.waiting) console.log(`  ${String(r.waiting).padStart(5)}  more like these, beyond --limit ${r.limit}`);
  console.log("left alone:");
  print(r.left);
  console.log(values.apply ? `\n${r.retried.length} sites are back in the queue with no attempts used` : "\nDry run: nothing was changed. Add --apply to retry them.");
} catch (err) {
  console.error(`retry:infra: ${err.message}`);
  process.exit(1);
}
