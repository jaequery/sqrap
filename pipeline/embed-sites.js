// Makes the site text embeddings find_designs ranks by (lib/agent-api.js
// agentMatch): one vector per public site, from a short text document about it
// (SITE_TEXT: name, domain, tagline, description, industry, styles, and the
// page patterns and section types captured on it), in `site_embeddings`
// (db/migrations/017).
//
// The vectors come from the local text model (BGE small, lib/text-embed.js):
// no key, no cost. Used by `npm run pipeline:local` and the (disabled) cron
// route (embedSitesNew: newest approvals first, a time-boxed batch per run) and
// scripts/backfill-site-embeddings.js. State is
// in the database, so both can stop anywhere and pick up where they left off.
// A site is pending when it has no vector, when its text changed since its
// vector was made (a new page, styles), when its vector is of another model
// (TEXT_EMBED_MODEL changed), or when it failed fewer than MAX_ATTEMPTS times.
import { all, run, tx } from "../lib/db.js";
import { EmbeddingsDisabled, embedTexts, TEXT_EMBED_MODEL, vectorText } from "../lib/embeddings.js";
import { publicSites } from "../lib/queries.js";

export const MAX_ATTEMPTS = 3;
// Texts per embedTexts call (and per transaction that stores them).
export const SITE_BATCH = 48;

// The document embedded for site `s`. NULL parts drop out of concat_ws.
export const SITE_TEXT = `concat_ws(E'\\n',
  coalesce(s.name, s.domain) || ' (' || s.domain || ')',
  s.tagline,
  left(s.description, 1000),
  'Industry: ' || s.industry,
  'Style: ' || nullif(array_to_string(s.style, ', '), ''),
  'Pages: ' || (SELECT string_agg(DISTINCT p.pattern, ', ' ORDER BY p.pattern) FROM pages p
    WHERE p.site_id = s.id AND p.pattern IS NOT NULL AND EXISTS (SELECT 1 FROM screens sc WHERE sc.page_id = p.id)),
  'Sections: ' || (SELECT string_agg(DISTINCT x.type, ', ' ORDER BY x.type) FROM screens sc JOIN sections x ON x.screen_id = sc.id
    WHERE sc.site_id = s.id AND x.type IS NOT NULL AND x.type <> 'Other'))`;
// (Sections are reached through screens: screens(site_id) and
// sections(screen_id) are indexed, sections(site_id) is not.)

const FROM = `sites s CROSS JOIN LATERAL (SELECT ${SITE_TEXT} AS text) t
  LEFT JOIN site_embeddings se ON se.site_id = s.id`;

function pendingWhere(params) {
  Object.assign(params, { maxAttempts: MAX_ATTEMPTS, model: TEXT_EMBED_MODEL });
  params.skip ??= [];
  return `${publicSites(params)} AND NOT (s.id = ANY(@skip))
    AND (se.site_id IS NULL OR se.model <> @model OR se.text_hash <> md5(t.text)
      OR (se.last_error IS NOT NULL AND se.attempts < @maxAttempts))`;
}

// How many public sites need a (new) text vector.
export async function countPendingSites() {
  const params = {};
  return Number((await all(`SELECT count(*) AS n FROM ${FROM} WHERE ${pendingWhere(params)}`, params))[0].n);
}

// Up to `n` sites waiting for a text vector, newest approval first, leaving out
// the ids in `skip`: [{ id, text, hash }].
export function pendingSites(n, skip = []) {
  const params = { n, skip: [...skip] };
  return all(`SELECT s.id, t.text, md5(t.text) AS hash FROM ${FROM} WHERE ${pendingWhere(params)}
    ORDER BY s.approved_at DESC NULLS LAST, s.id LIMIT @n`, params);
}

// Stores a vector, or with `error` one more failed attempt (counted from 1
// again when the text changed). A failure keeps the vector of the site's
// earlier text, so find_designs still has it; the row stays pending while it
// has an error and fewer than MAX_ATTEMPTS. Only while the site is public: a
// site that left view meanwhile has had its row purged.
export function saveSiteVector(r, { vector = null, error = null }) {
  const params = { id: r.id, model: TEXT_EMBED_MODEL, hash: r.hash, vec: vector && vectorText(vector), error, now: new Date().toISOString() };
  return run(`
    INSERT INTO site_embeddings (site_id, model, text_hash, embedding, attempts, last_error, created_at)
    SELECT s.id, @model, @hash, @vec::vector, CASE WHEN @error::text IS NULL THEN 0 ELSE 1 END, @error, @now
    FROM sites s WHERE s.id = @id AND ${publicSites(params)}
    ON CONFLICT (site_id) DO UPDATE SET model = excluded.model, text_hash = excluded.text_hash,
      embedding = coalesce(excluded.embedding, site_embeddings.embedding),
      attempts = CASE WHEN excluded.embedding IS NOT NULL THEN 0
        WHEN site_embeddings.text_hash = excluded.text_hash THEN site_embeddings.attempts + 1 ELSE 1 END,
      last_error = excluded.last_error, created_at = excluded.created_at`, params);
}

// A text the model cannot embed: the local model fails the same way every time
// (an error with no status, and no `code` as a database or network error has),
// as does an HTTP 4xx other than a timeout or rate limit.
const refused = (err) => (err.status == null ? !err.code : err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429);
const outOfTime = (err, signal) => signal?.aborted || err.name === "AbortError" || err.name === "TimeoutError";

// Embeds `rows` (from pendingSites) in calls of SITE_BATCH. Returns
// { embedded, failed, skipped, cost, failedIds }: `failed` texts the model
// refused (a failed attempt), `skipped` ones a timeout or error left for the
// next run; `failedIds` has both. With dryRun nothing is written. A model that
// cannot load (EmbeddingsDisabled) ends the whole run.
export async function embedSites(rows, { dryRun = false, signal, log = () => {} } = {}) {
  const out = { embedded: 0, failed: 0, skipped: 0, cost: 0, failedIds: [] };
  const skip = (r, message, refusedText = false) => {
    if (refusedText) out.failed++;
    else out.skipped++;
    out.failedIds.push(r.id);
    log(`  site ${r.id} ${refusedText ? "failed" : "skipped"}: ${message}`);
  };
  const embed = async (batch) => {
    const res = await embedTexts(batch.map((r) => r.text), { signal, inputType: "search_document" });
    out.cost += res.cost;
    if (dryRun) out.embedded += batch.length;
    else await tx(async () => { for (const [j, r] of batch.entries()) out.embedded += await saveSiteVector(r, { vector: res.vectors[j] }); });
  };
  for (let i = 0; i < rows.length; i += SITE_BATCH) {
    if (signal?.aborted) break;
    const batch = rows.slice(i, i + SITE_BATCH);
    try {
      await embed(batch);
    } catch (err) {
      if (err instanceof EmbeddingsDisabled) throw err;
      if (outOfTime(err, signal)) { for (const r of batch) skip(r, "timed out"); break; }
      if (!refused(err)) { for (const r of batch) skip(r, err.message); continue; }
      // One bad text fails the whole call: try them one by one, so only it is charged.
      for (const r of batch) {
        try {
          await embed([r]);
        } catch (e) {
          if (outOfTime(e, signal)) { skip(r, "timed out"); break; }
          skip(r, e.message, refused(e));
          if (refused(e) && !dryRun) await saveSiteVector(r, { error: String(e.message).slice(0, 500) }).catch((x) => log(`  could not record the failure: ${x.message}`));
        }
      }
    }
  }
  return out;
}

// Site vectors of sites that are no longer public: purgeSiteShots deletes them,
// but a batch that was running meanwhile, or a failed delete, can leave some.
export function sweepStaleSites() {
  const params = {};
  return run(`DELETE FROM site_embeddings se WHERE NOT EXISTS (SELECT 1 FROM sites s WHERE s.id = se.site_id AND ${publicSites(params)})`, params);
}

// The cron step: up to `limit` sites, newest approvals first, stopping at `signal`.
export async function embedSitesNew({ limit = 96, signal, log } = {}) {
  const totals = { embedded: 0, failed: 0, skipped: 0, cost: 0, swept: await sweepStaleSites() };
  const failed = new Set();
  let left = limit;
  while (left > 0 && !signal?.aborted) {
    const rows = await pendingSites(Math.min(left, SITE_BATCH), failed);
    if (!rows.length) break;
    const r = await embedSites(rows, { signal, log });
    totals.embedded += r.embedded;
    totals.failed += r.failed;
    totals.skipped += r.skipped;
    totals.cost += r.cost;
    r.failedIds.forEach((id) => failed.add(id));
    left -= rows.length;
  }
  return totals;
}
