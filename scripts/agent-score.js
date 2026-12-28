// Scores captured sites through the operator API (app/api/operator/work), for
// an agent that has only SQRAP_INGEST_TOKEN: no database, no image store, no
// AI key. README "Run it on Fredrin Cloud" has the automation's prompt.
//
// Usage: npm run -s agent:score -- start [--limit N]     begin a run and show the first request
//        npm run -s agent:score -- next                  the open request, or the next one
//        npm run -s agent:score -- answer <id> [<file>]  hand in the JSON answer (stdin without a file),
//                                                        then show the next request
//        npm run -s agent:score -- show <id>             a request again, with its full instructions
//        npm run -s agent:score -- skip <id>             give one request back, then show the next
//        npm run -s agent:score -- stop                  give the open request back and end the run
//        npm run -s agent:score -- queue                 how many sites wait
// --limit (default 60) bounds the requests of a run: once reached no new site
// is begun (one in progress is finished, so a run can go a few over).
//
// The token is read from the environment for each command, sent only to
// SQRAP_API_ORIGIN (default https://www.sqrap.com) and never printed or stored.
// The run's id, its open request and that request's images are kept in
// SQRAP_SCORE_DIR (default <tmp>/sqrap-score-<uid>).
// Exits 0, 1 when an answer was rejected or a call failed, 2 on bad usage.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { instructionsKey, requestText } from "../pipeline/judge/agent-text.js";

const USAGE = "usage: npm run -s agent:score -- start [--limit N] | next | answer <id> [<file>] | show <id> | skip <id> | stop | queue";
const ME = "npm run -s agent:score --";
const DEFAULT_LIMIT = 60;
const STALE_MS = 30 * 60 * 1000; // a run silent for this long has lost its lease
const TIMEOUT_MS = 90 * 1000;
const RETRIES = 3;

const fail = (message, code = 1) => {
  console.error(message);
  process.exit(code);
};
process.stdout.on("error", () => process.exit(0)); // a reader like `head` left

const args = process.argv.slice(2);
let limit = DEFAULT_LIMIT;
const flag = args.indexOf("--limit");
if (flag >= 0) {
  limit = Number(args[flag + 1]);
  if (!Number.isInteger(limit) || limit < 1 || args[0] !== "start") fail(USAGE, 2);
  args.splice(flag, 2);
}
const [command, id, file] = args;

/* ---------- The run on this machine ---------- */

const dir = path.resolve(process.env.SQRAP_SCORE_DIR || path.join(tmpdir(), `sqrap-score-${process.getuid?.() ?? "user"}`));
const runFile = path.join(dir, "run.json");

function readRun() {
  try {
    return JSON.parse(readFileSync(runFile, "utf8"));
  } catch {
    return null;
  }
}

function saveRun(run) {
  run.active = Date.now();
  writeFileSync(`${runFile}.tmp`, JSON.stringify(run, null, 2), { mode: 0o600 });
  renameSync(`${runFile}.tmp`, runFile);
}

function currentRun() {
  const run = readRun() ?? fail(`No run on this machine yet; begin one: ${ME} start`);
  if (!run.over && run.origin !== origin()) fail(`This run belongs to ${run.origin}, not ${origin()}`);
  return run;
}

// The open request, when `id` names it.
const openRequest = (run) => (id && run.open?.id === id ? run.open : fail(id ? `request ${id} is not the open one; run: ${ME} next` : USAGE, id ? 1 : 2));

/* ---------- The API ---------- */

function origin() {
  let url;
  try {
    url = new URL(process.env.SQRAP_API_ORIGIN || "https://www.sqrap.com");
  } catch {
    fail("SQRAP_API_ORIGIN is not a URL");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) fail("SQRAP_API_ORIGIN must be https");
  return url.origin;
}

function token() {
  const value = process.env.SQRAP_INGEST_TOKEN?.trim();
  if (!value || /\s/.test(value)) fail("SQRAP_INGEST_TOKEN is not set; nothing was claimed");
  return value;
}

// One call. A lost connection or a 5xx is tried again: every call is safe to
// repeat with the same run id. Returns { status, data, error } or, for an
// image, { status, bytes }.
async function call(run, method, route, body) {
  for (let attempt = 1; ; attempt++) {
    let res, bytes, why;
    try {
      res = await fetch(`${origin()}/api/operator/${route}`, {
        method,
        // Never follow a redirect with the token.
        redirect: "error",
        headers: {
          Authorization: `Bearer ${token()}`,
          ...(run ? { "Sqrap-Run": run.id } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      bytes = Buffer.from(await res.arrayBuffer());
    } catch (err) {
      why = err.cause?.message || err.message;
    }
    if (bytes && res.status < 500) {
      if (res.headers.get("content-type")?.startsWith("image/")) return { status: res.status, bytes };
      try {
        return { status: res.status, ...JSON.parse(bytes) };
      } catch {
        // The API answers JSON, except the plain 404 that hides it.
        fail(res.status === 404 ? `${origin()} refused the token (or has no operator API)` : `${origin()} answered ${res.status} without JSON`);
      }
    }
    if (attempt === RETRIES) fail(`${origin()} did not answer (${why ?? res.status}); run: ${ME} next`);
    await new Promise((resolve) => { setTimeout(resolve, attempt * 2000); });
  }
}

/* ---------- Commands ---------- */

function print(run, { full = false } = {}) {
  const key = instructionsKey(run.open);
  console.log(requestText(run.open, { me: ME, full: full || !run.seen.includes(key) }));
  if (!run.seen.includes(key)) run.seen.push(key);
  saveRun(run);
}

async function over(run, why) {
  const { data } = await call(run, "GET", "queue");
  const minutes = ((Date.now() - run.started) / 60000).toFixed(1);
  const t = run.totals;
  run.open = null;
  run.over = [
    `agent:score summary`,
    `  judged     ${t.approved + t.rejected + t.failed} (${t.approved} published, ${t.rejected} rejected, ${t.failed} failed)`,
    `  styled     ${t.style}, tag requests ${t.tags}, imagery ${t.imagery}`,
    `  requests   ${run.requests} in ${minutes} min${t.invalid ? `, ${t.invalid} rejected answers` : ""}${t.lost ? `, ${t.lost} given back or lost` : ""}`,
    `  in queue   ${data ? `${data.waiting.capture} to capture, ${data.waiting.judge} to judge, ${data.waiting.finish} approved to finish` : "?"}`,
    `  stopped    ${why}`,
  ].join("\n");
  saveRun(run);
  console.log(`RUN OVER\n${run.over}`);
}

async function next(run) {
  if (run.over) return console.log(`RUN OVER\n${run.over}`);
  for (;;) {
    // The server returns the open item again, so a lost response loses nothing.
    const spent = run.requests >= run.limit;
    const { data, error } = await call(run, "POST", "work", { resume: spent });
    if (error) fail(`${error.message}; run: ${ME} next`);
    const work = data.work;
    if (!work) return over(run, spent ? "request limit reached" : "nothing left to score");
    if (work.id !== run.open?.id) {
      rmSync(path.join(dir, "images"), { recursive: true, force: true });
      mkdirSync(path.join(dir, "images"));
      run.requests++;
      run.open = null;
      saveRun(run);
    }
    const files = await Promise.all(Array.from({ length: work.images }, async (_, i) => {
      const target = path.join(dir, "images", `${work.kind}-${run.requests}-${i + 1}.jpg`);
      if (run.open && existsSync(target)) return target;
      const image = await call(run, "GET", `work/${work.id}/images/${i + 1}`);
      if (!image.bytes) return null;
      writeFileSync(target, image.bytes);
      return target;
    }));
    // The item expired or its site opted out since: take the next one.
    if (files.includes(null)) {
      await call(run, "POST", `work/${work.id}/release`);
      run.totals.lost++;
      continue;
    }
    run.open = { ...work, parts: work.parts.map((p) => (p.image ? { image: files[p.image - 1] } : p)) };
    return print(run);
  }
}

async function start() {
  const old = readRun();
  const busy = old && !old.over && Date.now() - old.active < STALE_MS;
  if (busy) fail(`A run is open on this machine; go on with ${ME} next, or end it: ${ME} stop`);
  token();
  const run = {
    id: randomUUID(), origin: origin(), limit, started: Date.now(), requests: 0, open: null, seen: [], over: null,
    totals: { approved: 0, rejected: 0, failed: 0, style: 0, tags: 0, imagery: 0, invalid: 0, lost: 0 },
  };
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  rmSync(path.join(dir, "images"), { recursive: true, force: true });
  saveRun(run);
  await next(run);
}

async function answer(run) {
  const request = openRequest(run);
  let value;
  try {
    value = JSON.parse(readFileSync(file && file !== "-" ? file : 0, "utf8"));
  } catch (err) {
    fail(`NOT SENT: the answer is not JSON (${err.message}). Correct it and send it again: ${ME} answer ${id}`);
  }
  const { status, data, error } = await call(run, "POST", `work/${id}/answer`, { answer: value });
  if (status === 422) {
    const { problems, attemptsLeft } = error.fields;
    run.totals.invalid++;
    request.attemptsLeft = attemptsLeft;
    if (!attemptsLeft) {
      if (request.kind === "judge") run.totals.failed++;
      run.open = null;
    }
    saveRun(run);
    fail(`REJECTED ${id}:\n${problems.join("\n")}\n${attemptsLeft
      ? `${attemptsLeft} ${attemptsLeft === 1 ? "answer" : "answers"} left. Look again, correct it and send the whole object: ${ME} answer ${id}`
      : `No answers left for this request. Continue with: ${ME} next`}`);
  }
  if (error) {
    if (![404, 409, 410].includes(status)) fail(`${error.message}; run: ${ME} next`);
    run.totals.lost++;
    run.open = null;
    saveRun(run);
    console.log(`NOT STORED ${id}: ${error.message}\n`);
    return next(run);
  }
  run.totals[data.kind === "judge" ? data.status : data.kind]++;
  run.open = null;
  saveRun(run);
  const outcome = data.status ? `${data.status}${data.quality ? `, quality ${data.quality}` : ""}` : data.styles?.join(", ") ?? data.pattern ?? data.imagery;
  console.log(`ACCEPTED ${id} (${data.domain}: ${outcome})\n`);
  await next(run);
}

// Gives the open item back; one the server no longer knows is gone anyway.
async function release(run) {
  if (!run.open) return;
  await call(run, "POST", `work/${run.open.id}/release`);
  run.totals.lost++;
  run.open = null;
  saveRun(run);
}

if (command === "start") await start();
else if (command === "next") await next(currentRun());
else if (command === "answer") await answer(currentRun());
else if (command === "show") {
  const run = currentRun();
  openRequest(run);
  print(run, { full: true });
} else if (command === "skip") {
  const run = currentRun();
  openRequest(run);
  await release(run);
  await next(run);
} else if (command === "stop") {
  const run = currentRun();
  if (run.over) console.log(`RUN OVER\n${run.over}`);
  else {
    await release(run);
    await over(run, "the agent stopped the run");
  }
} else if (command === "queue") {
  const { data, error } = await call(null, "GET", "queue");
  if (error) fail(error.message);
  console.log(JSON.stringify(data, null, 2));
} else fail(USAGE, 2);
