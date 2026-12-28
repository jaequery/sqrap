// The capture work the operator API hands to a machine that has a browser but
// no database or image store key (app/api/operator/capture). Server only.
//
// Each site is a lease (./operator-leases.js) for CAPTURE_LEASE_MS, renewed
// while the machine works on it:
//
//   'capture'  a discovered site's home page. The site waits as 'queued', then
//              captured | discovered (another try) | failed | optout
//   'finish'   the subpages of an approved site, which stays public. Each is
//              stored on its own; the end is logged as 'subpages_captured'
//
// For every page the machine asks checkCapture (opt-out, renewal), loads it,
// asks grantUploads for permission to upload its images and then sends the page
// (savePage). Images go to a new random folder per page that nothing shows yet,
// and the page switches to them in one transaction, so a capture that stops
// halfway never touches an image in use; what it left is deleted (sweepUploads).
// The machine reports what it saw; which status that leads to is decided here
// and in ./capture-store.js, as for the pipeline with a database.
import { createHash, randomBytes } from "node:crypto";
import { storeFailure, storeHome, storeSubpage, storeSubpagesDone } from "./capture-store.js";
import { MAX_SUBPAGES, parse } from "./capture-schema.js";
import { all, claimOperatorSite, get, isOptedOut, moveSite, normalizeDomain, recordEvent, releaseExpiredLeases, run as exec, tx } from "./db.js";
import { closedError, closeLease, inMs, lockClaims, lockLease, lockSite, now, openLease, refuse } from "./operator-leases.js";
import { putShot, removeShots, shotSize, uploadGrant, useBlob } from "./shots.js";
import { registrableDomain } from "../pipeline/links.js";

export const CAPTURE_LEASE_MS = 15 * 60 * 1000;
const CAPTURE_MAX_MS = 2 * 60 * 60 * 1000; // renewals end here, whatever a stuck client does
const GRANT_MS = 10 * 60 * 1000;
const FINISH_TRIES = 3; // of a home page that must load to find the subpages
const CHECKS_AT_ONCE = 24;
const SWEEP_LIMIT = 2000;

const KINDS = ["capture", "finish"];
// The status a leased site must still have.
const HOLDS = { capture: "queued", finish: "approved" };

/* ---------- Leases ---------- */

const jobOf = (lease, site) => ({
  id: lease.id, kind: lease.kind, expiresAt: lease.expires_at, maxPages: lease.kind === "finish" ? MAX_SUBPAGES : 1,
  site: { id: site.id, domain: site.domain, url: site.url },
});

// Claims a site for the first of `kinds` that has one: { job }, null when none
// waits. A run may hold several; the same `key` returns the same job, so a lost
// response loses nothing. A run gets each site at most once per kind.
export async function claimCapture(run, body) {
  const { key, kinds } = parse("claim", body);
  await releaseExpiredLeases();
  return tx(async () => {
    await lockClaims();
    const mine = await all("SELECT * FROM operator_leases WHERE run_id = @run AND kind = ANY(@kinds::text[])", { run, kinds: KINDS });
    const again = mine.find((l) => l.state.key === key);
    if (again?.closed_at) throw closedError(again.outcome);
    if (again) return { job: jobOf(again, await get("SELECT * FROM sites WHERE id = @id", { id: again.site_id })) };
    for (const kind of kinds) {
      const site = await claimOperatorSite(kind, { exclude: mine.filter((l) => l.kind === kind).map((l) => l.site_id) });
      if (!site) continue;
      await recordEvent(site.id, "pipeline_claimed", { run, kind });
      return { job: jobOf(await openLease({ run, kind, siteId: site.id, state: { key, pages: [] }, ms: CAPTURE_LEASE_MS }), site) };
    }
    return { job: null };
  });
}

const hashOf = (body) => createHash("sha256").update(JSON.stringify(body)).digest("hex");

// Runs `fn(lease, site)` in a transaction that holds the run's open lease and
// its site. Refuses, closing the lease where that is due, when it expired, the
// site (or the page at `url`) opted out or something else changed the site.
// With `body` the call is remembered: the same one again, even after the lease
// closed, returns the first answer and changes nothing.
async function withLease({ id, run, url, body }, fn) {
  const hash = body === undefined ? null : hashOf(body);
  const { value, refused } = await tx(async () => {
    const lease = await lockLease(id, run, KINDS);
    if (hash && lease.answer_hash === hash) return { value: lease.verdict };
    if (lease.closed_at) return { refused: lease.outcome };
    if (lease.expires_at <= now()) return { refused: "expired" };
    const site = await lockSite(lease);
    if (site.status !== HOLDS[lease.kind]) return { refused: await drop(lease, "superseded") };
    if ((await isOptedOut(site.domain)) || (url && (await isOptedOut(normalizeDomain(new URL(url).hostname))))) {
      if (lease.kind === "capture") await storeFailure(site, { code: "optout", message: `${site.domain} has opted out of Sqrap` });
      return { refused: await drop(lease, "optout") };
    }
    const value = await fn(lease, site);
    if (hash) await exec("UPDATE operator_leases SET answer_hash = @hash, verdict = @verdict::jsonb WHERE id = @id", { id, hash, verdict: JSON.stringify(value) });
    return { value };
  });
  if (refused === "expired") await releaseExpiredLeases();
  if (refused) throw closedError(refused);
  return value;
}

async function drop(lease, outcome) {
  await closeLease(lease, outcome);
  await recordEvent(lease.site_id, "operator_released", { step: lease.kind, reason: outcome });
  return outcome;
}

// Before each page load, and now and then while working: refuses an opted-out
// site or page, else keeps the lease for another CAPTURE_LEASE_MS.
export function checkCapture({ id, run, body }) {
  const { url } = parse("check", body);
  return withLease({ id, run, url }, async (lease) => {
    const limit = new Date(Date.parse(lease.created_at) + CAPTURE_MAX_MS).toISOString();
    const until = inMs(CAPTURE_LEASE_MS);
    const { expires_at } = await get("UPDATE operator_leases SET expires_at = @at WHERE id = @id RETURNING expires_at", { id, at: until < limit ? until : limit });
    return { expiresAt: expires_at };
  });
}

// Gives a site back untouched: this was not the site's fault.
export async function releaseCapture({ id, run }) {
  const outcome = await tx(async () => {
    const lease = await lockLease(id, run, KINDS);
    if (lease.closed_at) return lease.outcome;
    if (lease.kind === "capture") await moveSite(lease.site_id, HOLDS.capture, "discovered");
    return drop(lease, "released");
  });
  if (!["released", "expired"].includes(outcome)) throw closedError(outcome);
  return { released: true };
}

/* ---------- Uploads ---------- */

// Permission to upload one page's images: { dir, expiresAt, files: [{ name,
// upload }] }, in the order asked for. `upload` is { pathname, token } for the
// Blob store, or { route }: this API, which then writes to local disk.
export function grantUploads({ id, run, body }) {
  const { files } = parse("uploads", body);
  return withLease({ id, run }, async (lease, site) => {
    const granted = await get("SELECT count(DISTINCT dir) AS n FROM operator_uploads WHERE lease_id = @id", { id });
    if (granted.n + lease.state.pages.length > 3 * MAX_SUBPAGES) throw refuse(429, "too_many", "Too many upload requests for this item");
    const dir = `${site.id}/${randomBytes(9).toString("hex")}/`;
    const until = Date.now() + GRANT_MS;
    const expiresAt = new Date(until).toISOString();
    await exec(`INSERT INTO operator_uploads (path, lease_id, dir, size, expires_at)
      SELECT @dir || f.name, @id, @dir, f.size, @expiresAt FROM unnest(@names::text[], @sizes::int[]) AS f(name, size)`,
    { dir, id, expiresAt, names: files.map((f) => f.name), sizes: files.map((f) => f.size) });
    return {
      dir, expiresAt,
      files: await Promise.all(files.map(async ({ name, size }) => ({
        name, upload: (await uploadGrant(dir + name, { size, until })) ?? { route: `capture/${id}/uploads/${dir}${name}` },
      }))),
    };
  });
}

// Takes an upload itself where there is no Blob store (a local server, tests),
// under the rules a Blob grant has: that path only, in time, the size asked
// for at most, WebP, and never over an existing image.
export async function receiveUpload({ id, run, path, request }) {
  const lease = await get("SELECT * FROM operator_leases WHERE id = @id AND run_id = @run", { id, run });
  const grant = lease && (await get("SELECT * FROM operator_uploads WHERE path = @path AND lease_id = @id", { path, id }));
  if (!grant || useBlob()) throw refuse(404, "unknown", "No such upload in this run");
  if (lease.closed_at) throw closedError(lease.outcome);
  if (grant.expires_at <= now()) throw refuse(403, "expired", "This upload permission expired");
  if (request.headers.get("content-type") !== "image/webp") throw refuse(415, "type", "Send image/webp");
  if (Number(request.headers.get("content-length")) > grant.size) throw refuse(413, "size", "Larger than allowed");
  const data = Buffer.from(await request.arrayBuffer());
  if (data.length > grant.size) throw refuse(413, "size", "Larger than allowed");
  if (data.toString("latin1", 0, 4) !== "RIFF" || data.toString("latin1", 8, 12) !== "WEBP") throw refuse(415, "type", "Not a WebP image");
  if ((await shotSize(path)) !== null) throw refuse(409, "exists", "Already uploaded");
  await putShot(path, data);
  return { size: data.length };
}

// Deletes the images no page came to use: those of closed leases, once the
// permission to upload them has run out too.
export async function sweepUploads() {
  const rows = await all(`SELECT u.path FROM operator_uploads u LEFT JOIN operator_leases l ON l.id = u.lease_id
    WHERE u.expires_at < @before AND (l.id IS NULL OR l.closed_at IS NOT NULL) LIMIT @limit`, { before: inMs(-60 * 1000), limit: SWEEP_LIMIT });
  if (!rows.length) return 0;
  const paths = rows.map((r) => r.path);
  await removeShots(paths);
  return exec("DELETE FROM operator_uploads WHERE path = ANY(@paths::text[])", { paths });
}

/* ---------- Results ---------- */

// The page with its image names turned into the paths under `dir`.
function placed(page, dir) {
  const tiles = (list) => list.map((t) => ({ ...t, path: dir + t.path }));
  const screens = Object.fromEntries(Object.entries(page.screens).map(([platform, s]) => [platform, {
    ...s, agentTiles: tiles(s.agentTiles),
    screen: { ...s.screen, fullPath: dir + s.screen.fullPath, lgPath: dir + s.screen.lgPath, smPath: dir + s.screen.smPath },
    sections: s.sections.map((x) => ({ ...x, imgPath: dir + x.imgPath, smPath: dir + x.smPath, agentTiles: tiles(x.agentTiles) })),
  }]));
  return { ...page, screens };
}

const pathsOf = (page) => Object.values(page.screens).flatMap(({ screen, agentTiles, sections }) => [
  screen.fullPath, screen.lgPath, screen.smPath, ...agentTiles.map((t) => t.path),
  ...sections.flatMap((s) => [s.imgPath, s.smPath, ...s.agentTiles.map((t) => t.path)]),
]);

// Refuses the page unless each of its images was granted to this lease in this
// folder, is used once and is in the store with the size announced.
async function checkUploaded(id, dir, paths) {
  if (new Set(paths).size !== paths.length) throw refuse(422, "invalid", "An image is used twice");
  const rows = await all("SELECT path, size FROM operator_uploads WHERE lease_id = @id AND dir = @dir", { id, dir });
  const sizes = new Map(rows.map((r) => [r.path, r.size]));
  if (paths.some((p) => !sizes.has(p))) throw refuse(422, "not_granted", "An image is not among this item's uploads");
  const missing = [];
  for (let i = 0; i < paths.length; i += CHECKS_AT_ONCE) {
    const batch = paths.slice(i, i + CHECKS_AT_ONCE);
    const found = await Promise.all(batch.map(shotSize));
    missing.push(...batch.filter((p, j) => found[j] !== sizes.get(p)));
  }
  if (missing.length) throw refuse(422, "not_uploaded", `${missing.length} images were not uploaded in full`);
}

// Stores a captured page. For a home page that ends the work: the site is
// captured, waiting to be judged. Returns { saved, path, screens, sections }.
export async function savePage({ id, run, body }) {
  const { dir, page: sent } = parse("page", body);
  const page = placed(sent, dir);
  const paths = pathsOf(page);
  const hash = hashOf(body);
  // Outside the transaction, which would hold the site while the store answers.
  // A repeated call finds its images taken already; withLease then answers it.
  await checkUploaded(id, dir, paths).catch(async (err) => {
    if (!(await get("SELECT 1 FROM operator_leases WHERE id = @id AND run_id = @run AND answer_hash = @hash", { id, run, hash }))) throw err;
  });
  return withLease({ id, run, url: page.url, body }, async (lease, site) => {
    const home = lease.kind === "capture";
    if (registrableDomain(new URL(page.url).hostname) !== registrableDomain(site.domain)) throw refuse(422, "wrong_site", `The page is not on ${site.domain}`);
    if (home !== (page.path === "/")) throw refuse(422, "wrong_page", home ? "Capture the home page" : "Capture subpages only");
    const pages = [...new Set([...lease.state.pages, page.path])];
    if (!home && pages.length > MAX_SUBPAGES) throw refuse(422, "too_many", `At most ${MAX_SUBPAGES} subpages`);
    // Gone when a sweep or another request took them meanwhile.
    const taken = await exec("DELETE FROM operator_uploads WHERE lease_id = @id AND path = ANY(@paths::text[])", { id, paths });
    if (taken !== paths.length) throw refuse(409, "used", "These images are already in use");
    const stored = home ? await storeHome(site, { ...page, pattern: "Home" }) : await storeSubpage(site, page);
    if (home) await closeLease(lease, "done");
    else await exec("UPDATE operator_leases SET state = state || @state::jsonb WHERE id = @id", { id, state: JSON.stringify({ pages }) });
    return { saved: true, path: page.path, ...stored };
  });
}

// Ends the capture of an approved site's subpages. `paths` are those the client
// picked (stored or not); the site's other subpages, from an earlier capture, go.
export function finishCapture({ id, run, body }) {
  const { paths, skipped } = parse("done", body);
  return withLease({ id, run, body }, async (lease, site) => {
    if (lease.kind !== "finish") throw refuse(422, "wrong_step", "Send the home page instead");
    const { pages } = lease.state;
    await storeSubpagesDone(site, [...pages, ...paths], skipped);
    await recordEvent(site.id, "subpages_captured", { pages: pages.length, skipped: skipped.length });
    await closeLease(lease, "done");
    return { done: true, pages: pages.length };
  });
}

// Records that a site could not be captured. For an approved site its home
// page did not load again: it is tried FINISH_TRIES times, then goes without subpages.
export function failCapture({ id, run, body }) {
  const { finalUrl, ...err } = parse("failure", body);
  return withLease({ id, run, body }, async (lease, site) => {
    if (lease.kind === "capture") {
      await storeFailure(site, { ...err, finalUrl: err.code === "redirected_offsite" ? finalUrl : undefined }, "discovered");
    } else {
      await recordEvent(site.id, "subpages_failed", err);
      const tries = await get("SELECT count(*) AS n FROM events WHERE site_id = @id AND kind = 'subpages_failed' AND at >= @since", { id: site.id, since: site.approved_at });
      if (tries.n >= FINISH_TRIES) await recordEvent(site.id, "subpages_captured", { pages: 0, gaveUp: err.code });
    }
    await closeLease(lease, "failed");
    return { recorded: true };
  });
}
