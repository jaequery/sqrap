// Measures layout outlines (outlineSections in pipeline/sections.js) for
// sections captured before capture stored them: loads each page again at the
// screen's viewport, prepares it like a capture (consent, lazy content, fonts)
// and measures the stored section boxes (y and height, css px), writing only
// sections.outline. No screenshot is taken and no image changes. A page that
// changed since its capture is measured as it is now, in the old boxes.
// robots.txt and opt-outs are honored; one page load at a time, at least a
// second apart.
//
// A dry run (the default) lists the screens it would measure. Pass --apply to
// load them and write the outlines. On a Worker, --apply only against a Neon
// branch or a local database, never the shared one.
// Usage: npm run outline:backfill [-- --apply] [--domain stripe.com] [--limit 100]
import "./env.js";
import { parseArgs } from "node:util";
import { isOptedOut, screensWithoutOutline, setSectionOutline } from "../lib/db.js";
import { outlineLine } from "../lib/outline.js";
import { closeBrowser, newContext } from "../pipeline/browser.js";
import { preparePage } from "../pipeline/prepare.js";
import { assertAllowed } from "../pipeline/robots.js";
import { outlineSections } from "../pipeline/sections.js";

const { values } = parseArgs({
  options: { apply: { type: "boolean", default: false }, domain: { type: "string" }, limit: { type: "string", default: "100" } },
});
const limit = Math.max(1, Number.parseInt(values.limit, 10) || 100);
const PAGE_TIMEOUT_MS = 90000;
const POLITE_MS = 1000;

const screens = await screensWithoutOutline({ domain: values.domain?.toLowerCase() ?? null, limit });
const urlOf = (sc) => sc.page_url || new URL(sc.path || "/", sc.site_url || `https://${sc.domain}/`).href;

if (!values.apply) {
  for (const sc of screens) console.log(`would measure ${sc.platform.padEnd(7)} ${urlOf(sc)} (${sc.sections.length} section${sc.sections.length === 1 ? "" : "s"})`);
  console.log(`${screens.length} screen${screens.length === 1 ? "" : "s"} with sections without an outline${screens.length === limit ? ` (first ${limit}; raise --limit for more)` : ""}. Dry run: pass --apply to measure and write them.`);
  process.exit(0);
}

// Loads `url` at `platform`, prepared like a capture, and returns the outline of each box.
async function measure(url, platform, boxes) {
  const context = await newContext(platform);
  const timer = setTimeout(() => context.close().catch(() => {}), PAGE_TIMEOUT_MS);
  try {
    const page = await context.newPage();
    await preparePage(page, url);
    return await outlineSections(page, boxes);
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
    const boxes = sc.sections.map((x) => ({ y: Number(x.y), height: Number(x.height) }));
    const outlines = await measure(url, sc.platform, boxes);
    if (!outlines.some(Boolean)) throw new Error("no outline measured");
    let n = 0;
    for (const [i, x] of sc.sections.entries()) {
      if (!outlines[i]) continue;
      await setSectionOutline(x.id, outlines[i]);
      n++;
    }
    totals.measured++;
    console.log(`ok      ${sc.platform.padEnd(7)} ${url}: ${n} of ${sc.sections.length} sections; first: ${outlineLine(null, outlines.find(Boolean))}`);
  } catch (err) {
    const skip = err.code === "robots_disallowed" || err.code === "optout";
    totals[skip ? "skipped" : "failed"]++;
    console.log(`${skip ? "skip   " : "fail   "} ${sc.platform.padEnd(7)} ${url}: ${String(err.message).split("\n")[0]}`);
  }
}
await closeBrowser();
console.log(`${totals.measured} screens measured, ${totals.skipped} skipped, ${totals.failed} failed.`);
