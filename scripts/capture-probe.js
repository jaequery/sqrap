// Tries the home page of each listed site the way capture would and prints why it
// can or cannot be captured: optout, robots_disallowed, blocked (a bot check or
// a 403/429), timeout, redirected_offsite, error or ok. Writes nothing to the
// database or the shots store. Run it where the capture runs (Vercel's datacenter
// IPs and a desktop machine can get different answers).
// Usage: npm run capture:probe -- <url> [url …] | --file seeds.txt [--headed] [--channel chrome] [--shots dir] [--json]
// Without DATABASE_URL the opt-out table is not checked (the output says so).
import "./env.js";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { getDomain } from "tldts";
import { isOptedOut } from "../lib/db.js";
import { closeBrowser, setChannel, setHeaded } from "../pipeline/browser.js";
import { shoot } from "../pipeline/capture.js";
import { readSeedFile } from "../pipeline/discover/seeds.js";
import { robotsAllows } from "../pipeline/robots.js";

const USAGE = "usage: npm run capture:probe -- <url> [url …] | --file seeds.txt [--headed] [--channel chrome] [--shots dir] [--json]";

let values, positionals;
try {
  ({ values, positionals } = parseArgs({
    options: {
      file: { type: "string" },
      headed: { type: "boolean", default: false },
      channel: { type: "string" },
      shots: { type: "string" },
      json: { type: "boolean", default: false },
    },
    allowPositionals: true,
  }));
} catch (err) {
  console.error(`${err.message}\n${USAGE}`);
  process.exit(2);
}

const inputs = [...positionals, ...(values.file ? readSeedFile(values.file) : [])];
if (!inputs.length) {
  console.error(USAGE);
  process.exit(2);
}

// The site capture would store for an input URL: its home page and domain.
function siteOf(input) {
  try {
    const u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    const host = u.hostname.replace(/\.$/, "").replace(/^www\./, "");
    const domain = getDomain(host, { allowPrivateDomains: true });
    return domain ? { domain, url: `https://${u.hostname}/` } : null;
  } catch {
    return null;
  }
}

const PROBE_TIMEOUT_MS = 150000;
const checkOptouts = !!process.env.DATABASE_URL;
setHeaded(values.headed);
setChannel(values.channel);
if (values.shots) mkdirSync(values.shots, { recursive: true });

const results = [];
const seen = new Set();
for (const input of inputs) {
  const site = siteOf(input);
  if (!site) {
    const row = { input, outcome: "error", detail: "not an http(s) URL with a registrable domain" };
    results.push(row);
    if (!values.json) console.log(`${input.padEnd(28)} ${row.outcome.padEnd(18)} ${row.detail}`);
    continue;
  }
  if (seen.has(site.domain)) continue;
  seen.add(site.domain);
  const row = { domain: site.domain, url: site.url };
  const started = Date.now();
  try {
    if (checkOptouts && (await isOptedOut(site.domain))) {
      Object.assign(row, { outcome: "optout", detail: "in the optouts table" });
    } else if (!(await robotsAllows(site.url))) {
      Object.assign(row, { outcome: "robots_disallowed", detail: "robots.txt disallows SqrapBot from /" });
    } else {
      // shoot() closes its context after 120s; a call that still never settles must not stall the list.
      let timer;
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error(`no answer after ${PROBE_TIMEOUT_MS / 1000}s`), { code: "timeout" })), PROBE_TIMEOUT_MS);
      });
      const shot = await Promise.race([shoot(site, site.url, "desktop"), deadline]).finally(() => clearTimeout(timer));
      Object.assign(row, { outcome: "ok", detail: `"${shot.title}" at ${shot.finalUrl}` });
      if (values.shots) {
        // The first fold, as the -lg thumbnail is cut (1200×750).
        const file = path.join(values.shots, `${site.domain}-lg.webp`);
        writeFileSync(file, await sharp(shot.png).resize(1200, 750, { fit: "cover", position: "top" }).webp({ quality: 80 }).toBuffer());
        row.shot = file;
      }
    }
  } catch (err) {
    // No browser means no answer for any site.
    if (/^browserType\.launch/.test(err.message)) {
      console.error(`could not start the browser: ${err.message.split("\n")[0]}`);
      process.exit(1);
    }
    const code = err.code === "blocked" || err.code === "redirected_offsite" || err.code === "timeout" ? err.code
      : err.name === "TimeoutError" ? "timeout" : "error";
    Object.assign(row, { outcome: code, detail: String(err.message).split("\n")[0].slice(0, 200) });
  }
  row.ms = Date.now() - started;
  results.push(row);
  if (!values.json) console.log(`${row.domain.padEnd(28)} ${row.outcome.padEnd(18)} ${row.detail}`);
}
await closeBrowser();

if (values.json) console.log(JSON.stringify({ optoutsChecked: checkOptouts, results }, null, 2));
else {
  const counts = {};
  for (const r of results) counts[r.outcome] = (counts[r.outcome] ?? 0) + 1;
  console.log(`\n${Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(", ")}`);
  if (!checkOptouts) console.log("DATABASE_URL is not set: the optouts table was not checked");
}
process.exit(0);
