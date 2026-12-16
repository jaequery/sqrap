// Prints the layout outline line of each section of live pages, as a capture
// would cut and measure them (preparePage, findSections, outlineSections),
// and writes the page and section screenshots to compare against. No database
// and no shots store: a check for pipeline/sections.js changes.
// robots.txt is honored; opt-outs too when DATABASE_URL is set.
// Usage: node scripts/check-outline.js stripe.com notion.com [--platform mobile] [--out dir]
import "./env.js";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { closeBrowser, newContext, VIEWPORTS } from "../pipeline/browser.js";
import { MAX_HEIGHT, preparePage } from "../pipeline/prepare.js";
import { findSections, guessSectionType, outlineSections } from "../pipeline/sections.js";
import robotsParser from "robots-parser";
import { BOT_NAME } from "../pipeline/browser.js";
import { outlineLine } from "../lib/outline.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { platform: { type: "string", default: "desktop" }, out: { type: "string" } },
});
const platform = values.platform;
const out = values.out;
if (out) mkdirSync(out, { recursive: true });

// assertAllowed (robots.txt and opt-outs) needs the database; without one, robots.txt alone.
async function allowed(url) {
  if (process.env.DATABASE_URL) return (await import("../pipeline/robots.js")).assertAllowed(url);
  const robotsUrl = new URL("/robots.txt", url).href;
  const res = await fetch(robotsUrl, { signal: AbortSignal.timeout(5000), headers: { "user-agent": `${BOT_NAME}/1.0` } }).catch(() => null);
  if (res?.ok && robotsParser(robotsUrl, await res.text()).isAllowed(url, BOT_NAME) === false) throw new Error(`robots.txt disallows ${url}`);
}

let failed = 0;
for (const ref of positionals) {
  const url = /^https?:/.test(ref) ? ref : `https://${ref}/`;
  const context = await newContext(platform);
  try {
    await allowed(url);
    const page = await context.newPage();
    await preparePage(page, url);
    const docHeight = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0));
    const { width, height: viewHeight } = VIEWPORTS[platform].viewport;
    const height = Math.max(viewHeight, Math.min(docHeight, MAX_HEIGHT, 8000));
    const sections = await findSections(page, height);
    const outlines = await outlineSections(page, sections);
    console.log(`\n${url} (${platform}, ${sections.length} sections)`);
    const slug = new URL(url).hostname.replace(/[^a-z0-9]+/gi, "-");
    const shot = out && await page.screenshot({ type: "png", fullPage: true, clip: { x: 0, y: 0, width, height }, animations: "disabled", timeout: 60000 });
    const dpr = VIEWPORTS[platform].deviceScaleFactor;
    for (const [i, s] of sections.entries()) {
      const type = guessSectionType(s, i, sections.length);
      console.log(`${String(i + 1).padStart(2)}. y ${String(s.y).padStart(5)}  ${outlineLine(type, outlines[i], s.height)}`);
      if (shot) {
        await sharp(shot).extract({ left: 0, top: Math.round(s.y * dpr), width: width * dpr, height: Math.max(1, Math.min(Math.round(s.height * dpr), (height - Math.round(s.y)) * dpr)) })
          .resize({ width: 720 }).webp({ quality: 70 }).toFile(path.join(out, `${slug}-${platform}-${String(i + 1).padStart(2, "0")}.webp`));
      }
    }
    if (shot) writeFileSync(path.join(out, `${slug}-${platform}-outlines.json`), JSON.stringify(outlines, null, 1));
    if (outlines.some((o) => !o)) failed++;
  } catch (err) {
    failed++;
    console.log(`\n${url}: ${err.message.split("\n")[0]}`);
  } finally {
    await context.close().catch(() => {});
  }
}
await closeBrowser();
process.exit(failed ? 1 : 0);
