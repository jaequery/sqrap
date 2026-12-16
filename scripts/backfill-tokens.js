// Measures design tokens (pipeline/tokens.js) for screens captured before
// capture stored them: loads each page again at the screen's viewport, prepares
// it like a capture (consent, lazy content, fonts) and writes only
// screens.tokens. No screenshot is taken and no image changes. robots.txt and
// opt-outs are honored; one page load at a time, at least a second apart.
//
// A dry run (the default) lists the screens it would measure. Pass --apply to
// load them and write the tokens. On a Worker, --apply only against a Neon
// branch or a local database, never the shared one.
// Usage: npm run tokens:backfill [-- --apply] [--domain stripe.com] [--limit 100]
import "./env.js";
import { parseArgs } from "node:util";
import { isOptedOut, screensWithoutTokens, setScreenTokens } from "../lib/db.js";
import { closeBrowser, newContext } from "../pipeline/browser.js";
import { preparePage } from "../pipeline/prepare.js";
import { assertAllowed } from "../pipeline/robots.js";
import { extractTokens } from "../pipeline/tokens.js";

const { values } = parseArgs({
  options: { apply: { type: "boolean", default: false }, domain: { type: "string" }, limit: { type: "string", default: "100" } },
});
const limit = Math.max(1, Number.parseInt(values.limit, 10) || 100);
const PAGE_TIMEOUT_MS = 90000;
const POLITE_MS = 1000;

const screens = await screensWithoutTokens({ domain: values.domain?.toLowerCase() ?? null, limit });
const urlOf = (sc) => sc.page_url || new URL(sc.path || "/", sc.site_url || `https://${sc.domain}/`).href;

if (!values.apply) {
  for (const sc of screens) console.log(`would measure ${sc.platform.padEnd(7)} ${urlOf(sc)}`);
  console.log(`${screens.length} screen${screens.length === 1 ? "" : "s"} without tokens${screens.length === limit ? ` (first ${limit}; raise --limit for more)` : ""}. Dry run: pass --apply to measure and write them.`);
  process.exit(0);
}

// Loads `url` at `platform`, prepared like a capture, and returns its tokens.
async function measure(url, platform) {
  const context = await newContext(platform);
  const timer = setTimeout(() => context.close().catch(() => {}), PAGE_TIMEOUT_MS);
  try {
    const page = await context.newPage();
    await preparePage(page, url);
    return await extractTokens(page);
  } finally {
    clearTimeout(timer);
    await context.close().catch(() => {});
  }
}

const totals = { measured: 0, skipped: 0, failed: 0 };
const optedOut = new Map();
let last = 0;
for (const sc of screens) {
  const url = urlOf(sc);
  try {
    if (!optedOut.has(sc.domain)) optedOut.set(sc.domain, await isOptedOut(sc.domain));
    if (optedOut.get(sc.domain)) {
      totals.skipped++;
      console.log(`skip    ${url}: opted out`);
      continue;
    }
    await assertAllowed(url);
    const wait = last + POLITE_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const tokens = await measure(url, sc.platform);
    if (!tokens) throw new Error("no tokens measured");
    await setScreenTokens(sc.id, tokens);
    totals.measured++;
    console.log(`ok      ${sc.platform.padEnd(7)} ${url}: h1 ${tokens.type.h1?.size ?? "—"}px, body ${tokens.fonts.body ?? "—"} ${tokens.type.body?.size ?? "—"}px, button radius ${tokens.radius.button ?? "—"}px`);
  } catch (err) {
    const skip = err.code === "robots_disallowed" || err.code === "optout";
    totals[skip ? "skipped" : "failed"]++;
    console.log(`${skip ? "skip   " : "fail   "} ${sc.platform.padEnd(7)} ${url}: ${String(err.message).split("\n")[0]}`);
  }
}
await closeBrowser();
console.log(`${totals.measured} measured, ${totals.skipped} skipped, ${totals.failed} failed.`);
