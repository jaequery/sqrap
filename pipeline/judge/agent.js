// The agent judge backend (SQRAP_JUDGE_BACKEND=agent, always on in
// `npm run pipeline:cloud`): the agent that started the run answers every
// structured call itself, in its own session. No key, no nested `claude`, and
// nothing here reads or needs the agent's credentials.
//
// The two sides meet in a mailbox, a directory outside the repo
// (SQRAP_AGENT_DIR, default <tmp>/sqrap-agent-<uid>):
//
//   run.json              the pipeline process that owns the mailbox, and its state
//   activity              touched whenever the agent runs a command
//   requests/<id>/        one open call: request.json and image-N.jpg (section crops
//                         share labelled sheets)
//   requests/<id>/answer.json   the agent's answer, taken by the pipeline
//   verdicts/<nonce>.json       what the pipeline said about that answer
//   stop                  the agent gave up (`npm run agent:judge -- stop`)
//
// The pipeline side (askAgent) writes requests and checks answers, so the
// agent's commands (scripts/agent-judge.js) never touch the database. Files
// appear by rename, so neither side reads a half-written one.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { SchemaError } from "./schema.js";

export const AGENT_MODEL = "fredrin-agent"; // what events and quality notes record
export const AGENT_ATTEMPTS = 3; // answers per call before the call counts as invalid
const POLL_MS = 200;

export const mailboxDir = () => path.resolve(process.env.SQRAP_AGENT_DIR || path.join(tmpdir(), `sqrap-agent-${process.getuid?.() ?? "user"}`));
export const inMailbox = (...parts) => path.join(mailboxDir(), ...parts);

// How long the agent may stay silent before an open call is given up.
const idleMs = () => {
  const n = Number(process.env.SQRAP_AGENT_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : 10 * 60 * 1000;
};

// The agent stopped answering, or told the run to stop. Every later call would
// wait for nothing, so the run ends its AI work and leaves the sites queued.
export class AgentGone extends Error {
  constructor(message) {
    super(message);
    this.code = "agent_gone";
  }
}

// Another live run owns the mailbox.
export class MailboxBusy extends Error {
  constructor(pid) {
    super(`another run (pid ${pid}) is using the agent mailbox ${mailboxDir()}; wait for it, or set SQRAP_AGENT_DIR to another directory`);
    this.code = "mailbox_busy";
  }
}

export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

export async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

export async function writeJson(file, data) {
  const tmp = `${file}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, file);
}

const mtime = async (file) => (await stat(file).catch(() => null))?.mtimeMs ?? 0;

/* ---------- The mailbox, owned by one pipeline process ---------- */

let owned = false;
let finished = false;
let closedWhy = null; // set once calls are given up
let requests = 0;

// Calls handed to the agent so far in this process (retries not counted).
export const agentRequests = () => requests;

// Synchronous, so it also runs from an exit handler.
function saveRun(fields) {
  const tmp = inMailbox(`run.json.${process.pid}.tmp`);
  writeFileSync(tmp, JSON.stringify({ pid: process.pid, ...fields }));
  renameSync(tmp, inMailbox("run.json"));
}

// Takes the mailbox for this process and empties what a dead run left there.
// Throws MailboxBusy when a live run has it. `owner` is the lock: mkdir is atomic.
export function openMailbox() {
  if (owned) return;
  mkdirSync(mailboxDir(), { recursive: true, mode: 0o700 });
  const lock = inMailbox("owner");
  for (let attempt = 0; ; attempt++) {
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx" });
      break;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      const pid = Number(readFileSync(lock, "utf8"));
      // An empty file is another run between creating and writing it.
      if (attempt || !pid || pidAlive(pid)) throw new MailboxBusy(pid || "starting");
      rmSync(lock, { force: true });
    }
  }
  owned = true;
  for (const name of ["requests", "verdicts", "stop", "activity"]) rmSync(inMailbox(name), { recursive: true, force: true });
  mkdirSync(inMailbox("requests"));
  mkdirSync(inMailbox("verdicts"));
  saveRun({ state: "running" });
  process.on("exit", (code) => {
    if (!finished) finishMailbox(`The run ended (exit code ${code}).`);
    rmSync(lock, { force: true });
  });
}

// No further calls in this run: `next` stops waiting. The process may still
// have work of its own (embeddings).
export function noMoreRequests() {
  if (owned && !finished) saveRun({ state: "finishing" });
}

// Whether the agent is gone or the run was told to stop.
export const agentIsGone = () => closedWhy != null;

// The last word of the run, shown by `next`; open calls are given up at once.
export function finishMailbox(summary) {
  if (!owned) return;
  finished = true;
  closedWhy ??= "the run is over";
  rmSync(inMailbox("requests"), { recursive: true, force: true });
  saveRun({ state: "done", ended: new Date().toISOString(), summary });
}

// Gives up every open and later call, so their sites are released right away.
export function abandonRequests(why) {
  closedWhy ??= why;
}

/* ---------- Checking an answer ---------- */

const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

// The parts of JSON Schema that ./schema.js uses. Returns what is wrong with
// `value`, one line each, so the agent can fix everything in one go.
export function schemaErrors(schema, value, at = "answer") {
  if (schema.anyOf) {
    if (schema.anyOf.some((s) => !schemaErrors(s, value, at).length)) return [];
    return [`${at} must be ${schema.anyOf.map((s) => s.type).join(" or ")}, got ${typeOf(value)}`];
  }
  const ok = schema.type === "integer" ? Number.isInteger(value) : typeOf(value) === schema.type;
  if (!ok) return [`${at} must be ${schema.type}, got ${value === undefined ? "nothing" : typeOf(value)}`];
  if (schema.enum && !schema.enum.includes(value)) return [`${at} is ${JSON.stringify(value).slice(0, 80)}; use exactly one of: ${schema.enum.join(", ")}`];
  if (schema.type === "array") return value.flatMap((v, i) => schemaErrors(schema.items, v, `${at}[${i}]`));
  if (schema.type === "object") {
    const extra = Object.keys(value).filter((k) => !Object.hasOwn(schema.properties, k));
    return [
      ...Object.entries(schema.properties).flatMap(([k, s]) => schemaErrors(s, Object.hasOwn(value, k) ? value[k] : undefined, `${at}.${k}`)),
      ...extra.map((k) => `${at}.${k.slice(0, 60)} is not a field of the schema`),
    ];
  }
  return [];
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new SchemaError(`answer is not JSON (${err.message})`);
  }
}

// The validated answer, or a SchemaError naming what is wrong, one problem per
// line. Shared with the operator API (lib/operator-work.js).
export function checkAnswer(value, schema, validate) {
  const errors = schemaErrors(schema, value);
  if (errors.length) throw new SchemaError(errors.slice(0, 12).join("\n"));
  return validate(value);
}

/* ---------- A call's images ---------- */

const SHEET_WIDTH = 1520; // three desktop crops (480px) to a row
const SHEET_HEIGHT = 1500;
const CROP_HEIGHT = 700;
const GAP = 16;
const LABEL = 30;

// The characters of a label ("s11") as strokes on a 10 x 16 grid. Drawn, not
// typeset: Vercel's functions have no fonts, where text comes out as boxes.
const GLYPHS = {
  s: "M9 8 Q9 6 5 6 Q1 6 1 8.5 Q1 10.5 5 11 Q9 11.5 9 13.5 Q9 16 5 16 Q1 16 1 14",
  0: "M5 0 Q9 0 9 8 Q9 16 5 16 Q1 16 1 8 Q1 0 5 0 Z", 1: "M2 3 L6 0 V16 M2 16 H9", 2: "M1 4 Q1 0 5 0 Q9 0 9 4 Q9 7 1 16 H9",
  3: "M1 0 H9 L5 6 Q9 6 9 11 Q9 16 5 16 Q1 16 1 13", 4: "M7 16 V0 L1 11 H9.5", 5: "M9 0 H2 L1 7 Q9 5 9 11 Q9 16 5 16 Q1 16 1 13",
  6: "M8 0 Q1 4 1 11 Q1 16 5 16 Q9 16 9 11 Q9 7 5 7 Q1 7 1 11", 7: "M1 0 H9 L4 16",
  8: "M5 7 Q1 7 1 3.5 Q1 0 5 0 Q9 0 9 3.5 Q9 7 5 7 Q0.5 7 0.5 11.5 Q0.5 16 5 16 Q9.5 16 9.5 11.5 Q9.5 7 5 7", 9: "M2 16 Q9 12 9 5 Q9 0 5 0 Q1 0 1 5 Q1 9 5 9 Q9 9 9 5",
};
const labelImage = (label) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="60" height="${LABEL}"><g fill="none" stroke="#c00" stroke-width="3" stroke-linejoin="round">${
  [...label].map((c, i) => `<path transform="translate(${2 + i * 15} 6)" d="${GLYPHS[c]}"/>`).join("")}</g></svg>`);

// Section crops are small and come up to 11 to a call, and an agent opens each
// file in a step of its own. So they are laid out in rows on as few sheets as
// fit, each under its id ("s3"), in reading order.
// `crops` is [{ label, data }]; returns [{ labels, data }]. The crops of one
// sheet laid out again on their own give the same sheet.
export async function sheets(crops) {
  const pages = [];
  let page = null;
  let x, y, rowHeight;
  for (const { label, data } of crops) {
    const { data: input, info } = await sharp(data).resize(SHEET_WIDTH - 2 * GAP, CROP_HEIGHT, { fit: "inside", withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
    if (page && x + info.width + GAP > SHEET_WIDTH) {
      x = GAP;
      y += rowHeight + GAP;
      rowHeight = 0;
    }
    if (!page || y + LABEL + info.height + GAP > SHEET_HEIGHT) {
      pages.push(page = { labels: [], parts: [], width: 0, height: 0 });
      x = GAP;
      y = GAP;
      rowHeight = 0;
    }
    const caption = labelImage(label);
    page.parts.push({ input: caption, left: x, top: y }, { input, left: x, top: y + LABEL });
    page.labels.push(label);
    rowHeight = Math.max(rowHeight, LABEL + info.height);
    page.width = Math.max(page.width, x + Math.max(info.width, 60) + GAP);
    page.height = Math.max(page.height, y + rowHeight + GAP);
    x += Math.max(info.width, 60) + GAP;
  }
  return Promise.all(pages.map(async ({ labels, parts, width, height }) => ({
    labels,
    data: await sharp({ create: { width, height, channels: 3, background: "#d8d8d8" } }).composite(parts).jpeg({ quality: 85 }).toBuffer(),
  })));
}

// A content array as an agent's request parts: { text } and { image }, where
// `read(block)` gives an image block's JPEG and `save(data, blocks)` stores one
// image, made from one block or from a sheet's ({ label, block }), and returns
// its reference. "Section <id> (<platform>)" and the image after it (tagSite)
// become a line and a place on a sheet.
export async function agentParts(content, { read, save }) {
  const isImage = (block) => block && block.type !== "text";
  const data = new Map(await Promise.all(content.filter(isImage).map(async (block) => [block, await read(block)])));
  const parts = [];
  const crops = [];
  const flush = async () => {
    const waiting = crops.splice(0);
    for (const sheet of await sheets(waiting)) {
      const image = await save(sheet.data, waiting.filter((c) => sheet.labels.includes(c.label)).map(({ label, block }) => ({ label, block })));
      parts.push({ text: `Sheet with ${sheet.labels.join(", ")}, left to right, top to bottom, each crop under its id:` }, { image });
    }
  };
  for (const [i, block] of content.entries()) {
    if (isImage(block)) {
      const label = /^Section (s\d+) \(/.exec(content[i - 1]?.text ?? "")?.[1];
      if (label) crops.push({ label, block, data: data.get(block) });
      else parts.push({ image: await save(data.get(block), [{ label: null, block }]) });
    } else {
      if (!isImage(content[i + 1])) await flush();
      parts.push({ text: block.text });
    }
  }
  await flush();
  return parts;
}

// The parts of the SDK's content array, with the images written to `dir`.
function writeParts(content, dir) {
  let images = 0;
  return agentParts(content, {
    read: (block) => Buffer.from(block.source.data, "base64"),
    save: async (data) => {
      const file = path.join(dir, `image-${++images}.jpg`);
      await writeFile(file, data);
      return file;
    },
  });
}

/* ---------- One structured call ---------- */

// Hands one call to the agent and waits for a valid answer. `content` is the
// SDK's content array (text and base64 image blocks). An invalid answer goes
// back with the reasons, up to AGENT_ATTEMPTS answers; then SchemaError.
// AgentGone when the agent is silent for too long or stopped the run.
export async function askAgent({ kind, system, content, schema, validate }) {
  openMailbox();
  if (closedWhy) throw new AgentGone(closedWhy);
  const id = `${String(++requests).padStart(4, "0")}-${randomBytes(3).toString("hex")}`;
  const dir = inMailbox("requests", id);
  await mkdir(dir, { recursive: true });
  try {
    const parts = await writeParts(content, dir);
    const created = Date.now();
    const request = { id, kind, system, schema, parts, attemptsLeft: AGENT_ATTEMPTS };
    await writeJson(path.join(dir, "request.json"), request);

    const answerFile = path.join(dir, "answer.json");
    for (;;) {
      if (closedWhy) throw new AgentGone(closedWhy);
      if (await mtime(inMailbox("stop"))) {
        abandonRequests("the agent stopped the run");
        continue;
      }
      const answer = await readJson(answerFile);
      if (!answer) {
        // Silence counts from the agent's last command. An agent that keeps
        // looking but never answers is given up after three times as long.
        const now = Date.now();
        const quiet = now - Math.max(created, await mtime(inMailbox("activity")));
        if (quiet > idleMs() || now - created > 3 * idleMs()) {
          abandonRequests(`the agent did not answer within ${Math.round((quiet > idleMs() ? quiet : now - created) / 1000)}s`);
          continue;
        }
        await sleep(POLL_MS);
        continue;
      }
      await rm(answerFile, { force: true });
      const verdict = (v) => writeJson(inMailbox("verdicts", `${path.basename(String(answer.nonce))}.json`), v);
      try {
        const value = checkAnswer(parse(answer.text), schema, validate);
        // Off the open list before the agent hears about it and asks for the next one.
        await rm(dir, { recursive: true, force: true });
        await verdict({ ok: true });
        return value;
      } catch (err) {
        if (!(err instanceof SchemaError)) throw err;
        request.attemptsLeft--;
        if (request.attemptsLeft) await writeJson(path.join(dir, "request.json"), request);
        else await rm(dir, { recursive: true, force: true });
        await verdict({ ok: false, error: err.message, attemptsLeft: request.attemptsLeft });
        if (!request.attemptsLeft) throw err;
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
