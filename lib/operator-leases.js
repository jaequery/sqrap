// Leases: how the operator API hands a site to one run (operator_leases,
// migrations 024 and 025). Server only. A lease has a random id only the run
// that claimed it can use, until it expires; while it is open nobody else gets
// the site. Scoring (lib/operator-work.js) and capturing
// (lib/operator-capture.js) both build on this.
import { randomBytes } from "node:crypto";
import { get, run as exec } from "./db.js";
import { httpError } from "./operator.js";

const LOCK = 7417060954; // serializes claims (db-migrate.js uses the number before)

export const now = () => new Date().toISOString();
export const inMs = (ms) => new Date(Date.now() + ms).toISOString();
export const refuse = (status, code, message) => httpError(status, message, { code });

const CLOSED = {
  expired: "This item expired; its site is back in the queue",
  released: "This item was released; its site is back in the queue",
  optout: "The site opted out; the answer was discarded",
  superseded: "The site changed meanwhile; the answer was discarded",
};
export const closedError = (outcome) => refuse(CLOSED[outcome] ? 410 : 409, outcome in CLOSED ? outcome : "used", CLOSED[outcome] ?? "This item was already answered");

// The caller's run id, from its Sqrap-Run header: the client makes one up per
// run and only that run can use the items it claims.
export function runOf(request) {
  const run = request.headers.get("sqrap-run") || "";
  if (!/^[\w-]{16,64}$/.test(run)) throw httpError(400, "Send a Sqrap-Run header: 16 to 64 letters, digits, - or _, the same for the whole run");
  return run;
}

// Takes turns: one claim at a time, until the transaction ends.
export const lockClaims = () => get("SELECT pg_advisory_xact_lock(@lock)", { lock: LOCK });

export function openLease({ run, kind, siteId, pageId = null, held = null, state = {}, attempts = 1, ms }) {
  return get(`
    INSERT INTO operator_leases (id, run_id, kind, site_id, page_id, held, state, attempts_left, created_at, expires_at)
    VALUES (@id, @run, @kind, @siteId, @pageId, @held, @state::jsonb, @attempts, @at, @expires) RETURNING *`,
  { id: randomBytes(24).toString("hex"), run, kind, siteId, pageId, held, state: JSON.stringify(state), attempts, at: now(), expires: inMs(ms) });
}

// False when it was closed already.
export const closeLease = async (lease, outcome) => !!(await exec("UPDATE operator_leases SET closed_at = @at, outcome = @outcome WHERE id = @id AND closed_at IS NULL", { id: lease.id, outcome, at: now() }));

// The run's lease of one of `kinds`, locked for the transaction. Another run's
// looks like one that never existed.
export async function lockLease(id, run, kinds) {
  const lease = await get("SELECT * FROM operator_leases WHERE id = @id AND run_id = @run AND kind = ANY(@kinds::text[]) FOR UPDATE", { id, run, kinds });
  if (!lease) throw refuse(404, "unknown", "No such item in this run");
  return lease;
}

export const lockSite = (lease) => get("SELECT * FROM sites WHERE id = @id FOR UPDATE", { id: lease.site_id });
