// The scoring work the operator API hands to an agent (app/api/operator/work).
// Server only. The agent gets one request at a time, built from the same
// prompts, schemas and images as every judge backend (pipeline/judge), and
// sends back nothing but a schema answer: what that answer does to a site is
// decided and stored here.
//
// Every item is a lease (operator_leases, migration 024) with a random id that
// only the run that claimed it can use, for LEASE_MS. A site goes
//
//   captured → judging → rejected | failed
//                      → capturing (approved, hidden) → style → tags → approved
//
// with one lease after another, each opened in the transaction that closes the
// one before, so the site is never held without a lease. Abandoned or released
// work goes back to where it was claimed from, never to failed. The home page
// is tagged as 'home_tagged', which leaves the site claimable by the pipeline's
// "finish" step for its subpages (claimOperatorSite in ./db.js).
import { createHash, randomBytes } from "node:crypto";
import {
  all, claimOperatorSite, get, getSite, inTx, isOptedOut, moveSite, operatorQueueCounts, queueCounts, recordEvent, releaseExpiredLeases, run as exec, setSiteStatus, statusCounts, tx,
} from "./db.js";
import { httpError } from "./operator.js";
import { AGENT_ATTEMPTS, AGENT_MODEL, agentParts, checkAnswer, sheets } from "../pipeline/judge/agent.js";
import { judgeImage } from "../pipeline/judge/images.js";
import {
  applyImagery, applyJudgement, applyPageTags, applyStyle, batchTags, deferJudgement, failImagery, failJudgement, failNoCapture, failStyle, finishTags,
  imageryRequest, judgeRequest, STYLE_MAX_ATTEMPTS, styleRequest, tagBatches, tagRequest, unlabeledPages, unstyledSites,
} from "../pipeline/judge/index.js";
import { SchemaError } from "../pipeline/judge/schema.js";

export const LEASE_MS = 30 * 60 * 1000; // as long as a silent pipeline run keeps its sites
const KEEP_MS = 7 * 24 * 60 * 60 * 1000; // closed leases, for retries and a look back
const CLAIM_MS = 20 * 1000; // stop skipping broken work and let the client ask again
const LOCK = 7417060954; // serializes claims (db-migrate.js uses the number before)

const now = () => new Date().toISOString();
const by = () => ({ model: AGENT_MODEL, usage: {}, cost: 0 });
const refuse = (status, code, message) => httpError(status, message, { code });
const CLOSED = {
  expired: "This item expired; its site is back in the queue",
  released: "This item was released; its site is back in the queue",
  optout: "The site opted out; the answer was discarded",
  superseded: "The site changed meanwhile; the answer was discarded",
};
const closedError = (outcome) => refuse(CLOSED[outcome] ? 410 : 409, outcome in CLOSED ? outcome : "used", CLOSED[outcome] ?? "This item was already answered");

// The caller's run id, from its Sqrap-Run header: the client makes one up per
// run and only that run can use the items it claims.
export function runOf(request) {
  const run = request.headers.get("sqrap-run") || "";
  if (!/^[\w-]{16,64}$/.test(run)) throw httpError(400, "Send a Sqrap-Run header: 16 to 64 letters, digits, - or _, the same for the whole run");
  return run;
}

/* ---------- Leases ---------- */

const pageOf = (lease) => (lease.page_id ? get("SELECT * FROM pages WHERE id = @id", { id: lease.page_id }) : null);

function open({ run, kind, siteId, pageId = null, held = null, state = {} }) {
  return get(`
    INSERT INTO operator_leases (id, run_id, kind, site_id, page_id, held, state, attempts_left, created_at, expires_at)
    VALUES (@id, @run, @kind, @siteId, @pageId, @held, @state::jsonb, @attempts, @at, @expires) RETURNING *`,
  {
    id: randomBytes(24).toString("hex"), run, kind, siteId, pageId, held, state: JSON.stringify(state),
    attempts: AGENT_ATTEMPTS, at: now(), expires: new Date(Date.now() + LEASE_MS).toISOString(),
  });
}

// False when it was closed already.
const close = async (lease, outcome) => !!(await exec("UPDATE operator_leases SET closed_at = @at, outcome = @outcome WHERE id = @id AND closed_at IS NULL", { id: lease.id, outcome, at: now() }));

// The run's lease, locked for the transaction. Another run's looks like one
// that never existed.
async function lockLease(id, run) {
  const lease = await get("SELECT * FROM operator_leases WHERE id = @id AND run_id = @run FOR UPDATE", { id, run });
  if (!lease) throw refuse(404, "unknown", "No such item in this run");
  return lease;
}

// The status a held site goes back to.
const giveBack = (lease) => (lease.held ? moveSite(lease.site_id, lease.held, lease.held === "judging" ? "captured" : "approved") : null);

/* ---------- What each step does with its outcome ---------- */

// Each step has `request` (null when there is nothing to show), and one of
// `done` (a valid answer), `failed` (no valid answer in AGENT_ATTEMPTS, or
// nothing to show: no `err`) and `error` (the request could not be built).
// They run in the transaction that closed the lease and open the site's next one.
const STEPS = {
  judge: {
    request: (lease, site) => judgeRequest(site),
    async done(lease, site, page, judgement) {
      const status = await applyJudgement(site, judgement, by());
      if (status === "approved") {
        // Hidden from the library until its style and tags are in.
        await moveSite(site.id, "approved", "capturing");
        await openStyle(lease.run_id, site);
      }
      return { status, quality: judgement.capture_ok ? judgement.quality : null };
    },
    async failed(lease, site, page, err) {
      await (err ? failJudgement(site, err, by()) : failNoCapture(site));
      return { status: "failed" };
    },
    error: (lease, site, page, err) => deferJudgement(site, "captured", err, by()),
  },
  style: {
    request: (lease, site) => styleRequest(site),
    async done(lease, site, page, answer) {
      await applyStyle(site, answer, by());
      if (lease.held) await openTags(lease.run_id, site);
      return { styles: answer.styles };
    },
    // Without a style the site still gets its tags; the style backlog tries again.
    async failed(lease, site, page, err) {
      await failStyle(site, err, by());
      if (lease.held) await openTags(lease.run_id, site);
    },
    async error(lease, site, page, err) {
      await recordEvent(site.id, "style_error", { message: String(err.message).slice(0, 500), status: null, ...by() });
      if (lease.held) await openTags(lease.run_id, site);
    },
  },
  tags: {
    request: (lease, site, page) => tagRequest(page, currentBatch(lease)),
    async done(lease, site, page, tags) {
      const { batches, answers } = lease.state;
      await nextTags(lease.run_id, site, page, batches, [...answers, batchTags(currentBatch(lease), tags)]);
      return { pattern: tags.pattern };
    },
    // As in the pipeline: the site goes live untagged and is tried again, 3 times at most.
    async failed(lease, site, page, err) {
      await recordEvent(site.id, "tag_error", { message: String(err.message).slice(0, 500), run: lease.run_id });
      await giveBack(lease);
    },
    error: (...args) => STEPS.tags.failed(...args),
  },
  imagery: {
    request: (lease, site, page) => imageryRequest(page),
    async done(lease, site, page, answer) {
      await applyImagery(page, answer, by());
      return { imagery: answer.imagery.primary };
    },
    failed: (lease, site, page, err) => failImagery(page, err, by()),
    error: (lease, site, page, err) => recordEvent(site.id, "imagery_error", { page: page.path, message: String(err.message).slice(0, 500), status: null, ...by() }),
  },
};

const currentBatch = ({ state }) => state.batches[state.answers.length];

const openStyle = (run, site) => open({ run, kind: "style", siteId: site.id, held: "capturing" });

async function openTags(run, site) {
  const home = await get("SELECT * FROM pages WHERE site_id = @siteId AND path = '/'", { siteId: site.id });
  return nextTags(run, site, home, home ? await tagBatches(home) : [], []);
}

// The home page's next tagging call, or, with every batch answered, its tags
// stored and the site back to approved: live, and still to be finished.
async function nextTags(run, site, home, batches, answers) {
  if (answers.length < batches.length) return open({ run, kind: "tags", siteId: site.id, pageId: home.id, held: "capturing", state: { batches, answers } });
  await finishTags(site, answers.length ? [await applyPageTags(home, answers)] : [], by(), { kind: "home_tagged" });
  await moveSite(site.id, "capturing", "approved");
  return null;
}

// Closes a lease and lets its step act on the outcome ("done", "failed" or "error").
async function settle(lease, site, page, outcome, value) {
  if (!inTx()) return tx(() => settle(lease, site, page, outcome, value));
  if (!(await close(lease, outcome))) return null; // expired or settled meanwhile
  return STEPS[lease.kind][outcome](lease, site, page, value);
}

/* ---------- Claiming ---------- */

// Opens the run's next lease: approved sites whose home page is not styled and
// tagged yet, captured sites, then the style and imagery backlog of public
// sites. Work this run could not finish is left to other runs.
async function openNext(run) {
  const unfinished = await all("SELECT site_id, page_id, kind FROM operator_leases WHERE run_id = @run AND closed_at IS NOT NULL AND outcome <> 'done'", { run });
  const exclude = unfinished.filter((l) => l.kind !== "imagery").map((l) => l.site_id);
  const claimed = (site, kind) => recordEvent(site.id, "pipeline_claimed", { run, kind });

  const home = await claimOperatorSite("home", { exclude });
  if (home) {
    await claimed(home, "home");
    const lease = !home.style && home.style_attempts < STYLE_MAX_ATTEMPTS ? await openStyle(run, home) : await openTags(run, home);
    // Null when there was nothing to tag: the site is done, take the next one.
    return lease ?? openNext(run);
  }
  const captured = await claimOperatorSite("judge", { exclude });
  if (captured) {
    await claimed(captured, "judge");
    return open({ run, kind: "judge", siteId: captured.id, held: "judging" });
  }
  const [unstyled] = await unstyledSites(1, exclude);
  if (unstyled) return open({ run, kind: "style", siteId: unstyled.id });
  const [page] = await unlabeledPages(1, unfinished.filter((l) => l.kind === "imagery").map((l) => l.page_id));
  return page ? open({ run, kind: "imagery", siteId: page.site_id, pageId: page.id }) : null;
}

// What the agent gets for a lease, or null when the lease was settled because
// it has no images to show.
async function present(lease) {
  const [site, page] = [await getSite(lease.site_id), await pageOf(lease)];
  const images = [];
  let request, parts;
  try {
    request = await STEPS[lease.kind].request(lease, site, page);
    parts = request && await agentParts(request.content, {
      read: (block) => judgeImage(block.path),
      save: (data, blocks) => images.push(blocks.map(({ label, block }) => ({ label, path: block.path }))),
    });
  } catch (err) {
    // The item stays held: the client asks again and gets it back.
    if (err.code === "shot_unavailable") throw httpError(503, "The image store did not answer; ask again");
    console.error(`operator work: ${lease.kind} request for ${site.domain}: ${err.message}`);
    await settle(lease, site, page, "error", err);
    return null;
  }
  if (!request) {
    await settle(lease, site, page, "failed");
    return null;
  }
  // The image links only ever lead to what this lease shows.
  await exec("UPDATE operator_leases SET state = state || @images::jsonb WHERE id = @id", { id: lease.id, images: JSON.stringify({ images }) });
  return {
    id: lease.id, kind: lease.kind, domain: site.domain, attemptsLeft: lease.attempts_left, expiresAt: lease.expires_at,
    system: request.system, schema: request.schema, parts, images: images.length,
  };
}

// The run's open item again (after a lost response), or its next one:
// { work }, null when nothing waits. With `resume` no new site is taken: only
// a site already begun goes on.
export async function claimWork(run, { resume = false } = {}) {
  await releaseExpiredLeases();
  await exec("DELETE FROM operator_leases WHERE closed_at < @before", { before: new Date(Date.now() - KEEP_MS).toISOString() });
  const deadline = Date.now() + CLAIM_MS;
  while (Date.now() < deadline) {
    const lease = await tx(async () => {
      await get("SELECT pg_advisory_xact_lock(@lock)", { lock: LOCK });
      const held = await get("SELECT * FROM operator_leases WHERE run_id = @run AND closed_at IS NULL ORDER BY created_at LIMIT 1 FOR UPDATE", { run });
      if (held && !(await dropStale(held, await lockSite(held), await pageOf(held)))) return held;
      return resume ? null : openNext(run);
    });
    if (!lease) return { work: null };
    const work = await present(lease);
    if (work) return { work };
  }
  throw httpError(503, "Too much of the queue has missing images; ask again");
}

/* ---------- Answering ---------- */

// Checks and stores the answer to an item. Returns the verdict:
// { accepted: true, kind, domain, ... } or { accepted: false, problems,
// attemptsLeft }. The same answer again gets the same verdict and changes
// nothing. Throws for an item that is unknown, used, expired, opted out or
// no longer needed.
export async function answerWork({ id, run, answer }) {
  const hash = createHash("sha256").update(JSON.stringify(answer ?? null)).digest("hex");
  // Refusals that also close the item come back as a value: a throw would undo that.
  const { verdict, refused } = await tx(async () => {
    const lease = await lockLease(id, run);
    if (lease.answer_hash === hash) return { verdict: lease.verdict };
    if (lease.closed_at) return { refused: lease.outcome };

    const site = await lockSite(lease);
    const page = await pageOf(lease);
    const stale = await dropStale(lease, site, page);
    if (stale) return { refused: stale };
    const request = await STEPS[lease.kind].request(lease, site, page);
    if (!request) return { refused: await drop(lease, "superseded") };

    const save = async (result) => {
      await exec("UPDATE operator_leases SET answer_hash = @hash, verdict = @verdict::jsonb, attempts_left = @left WHERE id = @id",
        { id: lease.id, hash, verdict: JSON.stringify(result), left: result.attemptsLeft ?? lease.attempts_left });
      return { verdict: result };
    };
    let value;
    try {
      value = checkAnswer(answer, request.schema, request.validate);
    } catch (err) {
      if (!(err instanceof SchemaError)) throw err;
      const attemptsLeft = lease.attempts_left - 1;
      if (!attemptsLeft) await settle(lease, site, page, "failed", err);
      return save({ accepted: false, problems: err.message.split("\n"), attemptsLeft });
    }
    return save({ accepted: true, kind: lease.kind, domain: site.domain, ...(await settle(lease, site, page, "done", value)) });
  });
  if (refused) throw closedError(refused);
  return verdict;
}

const lockSite = (lease) => get("SELECT * FROM sites WHERE id = @id FOR UPDATE", { id: lease.site_id });

// Closes a lease without an answer and gives its site back. Returns the outcome.
async function drop(lease, outcome) {
  await close(lease, outcome);
  await giveBack(lease);
  await recordEvent(lease.site_id, "operator_released", { step: lease.kind, reason: outcome });
  return outcome;
}

// Drops a lease that expired or whose site opted out or changed since, and
// says which; null when the item still stands.
async function dropStale(lease, site, page) {
  if (lease.expires_at <= now()) return drop(lease, "expired");
  if (await isOptedOut(site.domain)) {
    // An unjudged site leaves the queue; one approved before stays hidden by its opt-out.
    if (lease.held === "judging" && site.status === "judging") await setSiteStatus(site.id, "optout");
    return drop(lease, "optout");
  }
  return stillWanted(lease, site, page) ? null : drop(lease, "superseded");
}

// Whether the site still waits for this answer (an admin or another run may
// have changed it).
function stillWanted(lease, site, page) {
  if (lease.held) return site.status === lease.held;
  if (!["approved", "capturing"].includes(site.status)) return false;
  return lease.kind === "style" ? !site.style : !!page && !page.imagery;
}

// Gives an item back to the queue. Releasing it twice is fine.
export async function releaseWork({ id, run }) {
  const outcome = await tx(async () => {
    const lease = await lockLease(id, run);
    return lease.closed_at ? lease.outcome : drop(lease, "released");
  });
  if (!["released", "expired"].includes(outcome)) throw closedError(outcome);
  return { released: true };
}

/* ---------- Images and counts ---------- */

// Image `n` (from 1) of an open item, as a JPEG buffer.
export async function workImage({ id, run, n }) {
  const lease = await get("SELECT * FROM operator_leases WHERE id = @id AND run_id = @run", { id, run });
  const blocks = lease?.state.images?.[n - 1];
  if (!blocks) throw refuse(404, "unknown", "No such image in this run");
  if (lease.closed_at) throw closedError(lease.outcome);
  if (lease.expires_at <= now()) throw closedError("expired");
  if (await isOptedOut((await getSite(lease.site_id)).domain)) throw closedError("optout");
  const loaded = await Promise.all(blocks.map(async ({ label, path }) => ({ label, data: await judgeImage(path) })));
  return loaded[0].label ? (await sheets(loaded))[0].data : loaded[0].data;
}

// Sites per status, how many wait for each pipeline step (queueCounts), and
// how many this API could hand out now.
export async function workQueue() {
  const [waiting, statuses, scoring] = await Promise.all([queueCounts(), statusCounts(), operatorQueueCounts()]);
  return { waiting, statuses, scoring };
}
