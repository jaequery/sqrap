// The half of the pipeline that needs a browser and a CPU, through the operator
// API (app/api/operator), for a machine that has only SQRAP_INGEST_TOKEN: no
// database, no image store, no AI key. The other half, judging and tagging, is
// scripts/agent-score.js. README "Run it on Fredrin Cloud" has the automation's
// prompt. Never imports lib/db.js.
//
// Usage: npm run pipeline:cloud -- [--steps discover,finish,capture,embed] [--limit 8]
//        [--concurrency 2] [--subpages 4] [--discover-limit 50] [--embed-minutes 5]
//        npm run pipeline:cloud -- --domains a.com,b.com   add these sites first (still in turn with the queue)
// The steps, all by default and always in this order:
//   discover  reads galleries for new sites, when fewer than --limit wait to be captured
//   finish    captures the subpages of approved sites
//   capture   captures the home pages of new sites, unless --limit wait to be judged
//   embed     vectors for similarity search, on this machine's CPU
// --limit bounds the sites of finish and capture together.
// Ctrl-C once finishes the sites in progress; twice gives them back and quits.
// Exits 0 when the run ended normally, 1 when Sqrap could not be reached or
// refused the token, 2 on bad usage.
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { closeBrowser, getBrowser, setOwnSignals } from "../pipeline/browser.js";
import { captureHome, captureSubpages } from "../pipeline/capture.js";
import { discover } from "../pipeline/discover/index.js";
import { ask, request, token } from "../pipeline/operator-client.js";
import { apiStore } from "../pipeline/store-api.js";
import { useStore } from "../pipeline/store.js";
import { EMBED_MODEL, TEXT_EMBED_MODEL } from "../lib/embed-model.js";
import { siglipEmbed } from "../lib/siglip.js";
import { textEmbed } from "../lib/text-embed.js";

const USAGE = "usage: npm run pipeline:cloud -- [--steps discover,finish,capture,embed] [--limit N] [--concurrency C] [--subpages N] [--discover-limit N] [--embed-minutes N] [--domains a.com,b.com]";
const STEPS = ["discover", "finish", "capture", "embed"];
const DISCOVER_MS = 3 * 60 * 1000;
const RENEW_MS = 4 * 60 * 1000;
const RECYCLE_EVERY = 25; // sites per browser, to keep Chromium's memory in check
const EMBED_BATCH = 16;

const fail = (message, code = 1) => {
  console.error(message);
  process.exit(code);
};
let values;
try {
  ({ values } = parseArgs({
    options: {
      steps: { type: "string", default: STEPS.join(",") },
      limit: { type: "string", default: "8" },
      concurrency: { type: "string", default: "2" },
      subpages: { type: "string", default: "4" },
      "discover-limit": { type: "string", default: "50" },
      "embed-minutes": { type: "string", default: "5" },
      domains: { type: "string" },
    },
  }));
} catch (err) {
  fail(`${err.message}\n${USAGE}`, 2);
}
const count = (flag, max = Infinity) => {
  const n = Number(values[flag]);
  if (!Number.isInteger(n) || n < 1 || n > max) fail(`--${flag} must be a whole number from 1${max < Infinity ? ` to ${max}` : ""}\n${USAGE}`, 2);
  return n;
};
const steps = values.steps.split(",").map((s) => s.trim());
if (steps.some((s) => !STEPS.includes(s))) fail(`--steps takes ${STEPS.join(", ")}\n${USAGE}`, 2);
const limit = count("limit");
const concurrency = count("concurrency", 8);
const subpages = count("subpages", 8);
const discoverLimit = count("discover-limit");
const embedMs = count("embed-minutes") * 60 * 1000;

const run = randomUUID();
const store = apiStore(run);
useStore(store);

const started = Date.now();
const totals = { discovered: 0, captured: 0, finished: 0, pages: 0, skipped: 0, failed: 0, lost: 0, images: 0, texts: 0 };
const problems = [];

/* ---------- Stopping ---------- */

const stopping = new AbortController();
const held = new Set(); // sites claimed and not settled
setOwnSignals(true);
let signals = 0;
for (const name of ["SIGINT", "SIGTERM"]) {
  process.on(name, async () => {
    if (++signals === 1) {
      console.log(`\n${name}: finishing the sites in progress, then stopping (again to quit now)`);
      stopping.abort();
      return;
    }
    console.log(`\n${name}: giving ${held.size} sites back and quitting`);
    await Promise.allSettled([...held].map((site) => store.release(site)));
    await closeBrowser();
    process.exit(130);
  });
}

/* ---------- Steps ---------- */

const secs = (since) => `${((Date.now() - since) / 1000).toFixed(1)}s`;
const firstLine = (err) => String(err.message).split("\n")[0];

async function work({ kind, maxPages, site }) {
  const t = Date.now();
  held.add(site);
  // Sites with many or slow pages outlast one claim.
  const renewal = setInterval(() => store.renew(site).catch(() => {}), RENEW_MS);
  try {
    if (kind === "capture") {
      const home = await captureHome(site);
      totals.captured++;
      console.log(`${site.domain} captured (${home.sections} sections) ${secs(t)}`);
      return;
    }
    try {
      const sub = await captureSubpages(site, { max: Math.min(subpages, maxPages) });
      totals.finished++;
      totals.pages += sub.pages;
      console.log(`${site.domain} subpages captured (${sub.pages} pages${sub.skipped.length ? `, skipped ${sub.skipped.map((s) => `${s.path}: ${String(s.reason).split("\n")[0]}`).join("; ")}` : ""}) ${secs(t)}`);
    } catch (err) {
      await store.reportFailure(site, err);
      throw err;
    }
  } catch (err) {
    const what = err.abandon ? "lost" : ["optout", "robots_disallowed"].includes(err.code) ? "skipped" : "failed";
    totals[what]++;
    console.log(`${site.domain} ${kind} ${what === "lost" ? "given back" : what}: ${err.code ?? ""} ${firstLine(err)} ${secs(t)}`);
    // Sqrap itself is down or refuses us: claiming more sites would only hold them.
    if (err.abandon && (err.status === null || err.status >= 500)) throw err;
  } finally {
    clearInterval(renewal);
    held.delete(site);
  }
}

// Sites of `kinds` until --limit, several at a time, a fresh browser per RECYCLE_EVERY.
let begun = 0;
async function advance(kinds) {
  let more = true;
  while (more && begun < limit && !stopping.signal.aborted) {
    // A machine whose browser cannot start must not spend the sites' attempts.
    await getBrowser();
    let left = Math.min(RECYCLE_EVERY, limit - begun);
    const workers = Array.from({ length: concurrency }, async () => {
      while (left > 0 && more && !stopping.signal.aborted) {
        left--;
        begun++;
        const job = await store.claimCapture(kinds);
        if (!job) {
          begun--;
          more = false;
          return;
        }
        await work(job);
      }
    });
    const failed = (await Promise.allSettled(workers)).find((r) => r.status === "rejected");
    await closeBrowser();
    if (failed) throw failed.reason;
  }
}

// `make(inputs)` for a batch, or one by one when an input spoils it.
// Returns [{ id, vector } | { id, error }].
async function vectors(items, make) {
  try {
    const out = await make(items.map((i) => i.input));
    return items.map(({ id }, i) => ({ id, vector: out[i] }));
  } catch (err) {
    if (err.modelLoad || err.status !== 422) throw err;
    if (items.length === 1) return [{ id: items[0].id, error: err.message }];
    const out = [];
    for (const item of items) out.push(...(await vectors([item], make)));
    return out;
  }
}

async function readImage(path) {
  const res = await request("GET", path);
  if (res.status !== 200 && res.status !== 404) throw new Error(`could not read ${path} (${res.status})`);
  return res.status === 200 ? res.bytes : null;
}

async function embed(kind, until) {
  const [model, make] = kind === "sites" ? [TEXT_EMBED_MODEL, textEmbed] : [EMBED_MODEL, siglipEmbed];
  while (Date.now() < until && !stopping.signal.aborted) {
    const claim = await ask(run, "POST", "embeddings/claim", { kind, limit: EMBED_BATCH });
    if (!claim.items.length) return;
    if (claim.model !== model) throw new Error(`Sqrap now uses ${claim.model}; update this checkout`);
    const ready = [], items = [];
    await Promise.all(claim.items.map(async ({ id, image, text }) => {
      const input = text ?? (await readImage(image));
      if (input == null) items.push({ id, error: `image ${image} is missing` });
      else ready.push({ id, input });
    }));
    if (ready.length) items.push(...(await vectors(ready, make)));
    const { stored } = await ask(run, "POST", "embeddings", { kind, model, items });
    totals[kind === "sites" ? "texts" : "images"] += stored;
  }
}

// A step that fails is reported and does not stop the next ones.
async function step(name, fn) {
  if (stopping.signal.aborted) return;
  try {
    await fn();
  } catch (err) {
    problems.push(`${name}: ${firstLine(err)}`);
    console.error(`${name} failed: ${firstLine(err)}`);
    if (process.env.DEBUG) console.error(err.stack);
  }
}

/* ---------- The run ---------- */

const queue = () => ask(null, "GET", "queue");

let before;
try {
  token();
  before = await queue();
} catch (err) {
  fail(`pipeline:cloud: ${err.message}`);
}
await step("chores", () => ask(run, "POST", "chores", {}));
if (values.domains) {
  await step("domains", async () => {
    const { results } = await ask(run, "POST", "sites", { urls: values.domains.split(",").map((d) => d.trim()).filter(Boolean) });
    for (const { url, result } of results) console.log(`${url}: ${result}`);
  });
}
if (steps.includes("discover")) {
  if (before.capturing.capture >= limit) console.log(`${before.capturing.capture} sites already wait to be captured, so no galleries are read`);
  else {
    await step("discover", async () => {
      totals.discovered = (await discover({ sources: process.env.BRAVE_API_KEY ? ["galleries", "search"] : ["galleries"], limit: discoverLimit, until: Date.now() + DISCOVER_MS })).inserted;
    });
  }
}
if (steps.includes("finish")) await step("finish", () => advance(["finish"]));
if (steps.includes("capture")) {
  if (before.scoring.judge >= limit) console.log(`${before.scoring.judge} captured sites already wait to be judged, so no new ones are captured`);
  else await step("capture", () => advance(["capture"]));
}
await closeBrowser();
if (steps.includes("embed")) {
  const until = Date.now() + embedMs;
  for (const kind of ["sites", "sections", "screens"]) await step(`embed ${kind}`, () => embed(kind, until));
}

const after = await queue().catch(() => null);
console.log([
  "",
  "pipeline:cloud summary",
  `  discovered ${totals.discovered} new sites`,
  `  captured   ${totals.captured} home pages, ${totals.pages} subpages of ${totals.finished} approved sites`,
  `  not taken  ${totals.failed} failed, ${totals.skipped} skipped (robots.txt, opt-out), ${totals.lost} given back`,
  `  embedded   ${totals.images} images, ${totals.texts} site texts`,
  `  in queue   ${after ? `${after.capturing.capture} to capture, ${after.capturing.finish} approved to finish, ${after.scoring.judge + after.scoring.home + after.scoring.pages} to score, ${after.embedding.sections + after.embedding.screens} images to embed` : "?"}`,
  `  time       ${((Date.now() - started) / 60000).toFixed(1)} min${stopping.signal.aborted ? ", interrupted" : ""}`,
  ...problems.map((p) => `  problem    ${p}`),
].join("\n"));
process.exit(problems.length ? 1 : 0);
