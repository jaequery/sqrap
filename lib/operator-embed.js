// Embedding work for the operator API (app/api/operator/embeddings): the
// client gets images and site texts without a current vector, runs the models
// on its own CPU and sends the vectors back. Server only. Site texts go the
// same way as images, rather than being embedded here: one path for both, and
// no model run inside a request.
//
// What is handed out is held for the run (operator_embeds, migration 025), so
// two runs do not embed the same row and a run can store vectors only for rows
// it was given.
import { z } from "zod";
import { all, get, run as exec, tx } from "./db.js";
import { EMBED_DIMS, EMBED_MODEL, TEXT_DIMS, TEXT_EMBED_MODEL } from "./embeddings.js";
import { checked } from "./operator.js";
import { inMs, lockClaims, now, refuse } from "./operator-leases.js";
import { countPending, pendingRows, saveVector } from "../pipeline/embed.js";
import { countPendingSites, pendingSites, saveSiteVector } from "../pipeline/embed-sites.js";

const HOLD_MS = 15 * 60 * 1000;
const MAX_ITEMS = 32;

const KINDS = {
  sections: { model: EMBED_MODEL, dims: EMBED_DIMS, pending: (n, skip) => pendingRows("sections", n, skip) },
  screens: { model: EMBED_MODEL, dims: EMBED_DIMS, pending: (n, skip) => pendingRows("screens", n, skip) },
  sites: { model: TEXT_EMBED_MODEL, dims: TEXT_DIMS, pending: pendingSites },
};

const kind = z.enum(Object.keys(KINDS));
const CLAIM = z.object({ kind, limit: z.number().int().min(1).max(MAX_ITEMS).default(MAX_ITEMS) });
const STORE = z.object({
  kind, model: z.string(),
  items: z.array(z.union([
    z.object({ id: z.string().max(100), vector: z.array(z.number().finite()) }),
    z.object({ id: z.string().max(100), error: z.string().min(1).transform((s) => s.replace(/\0/g, "").slice(0, 500)) }),
  ])).min(1).max(MAX_ITEMS),
});

// Up to `limit` rows of `kind` without a current vector: { kind, model, dims,
// items: [{ id, image }] }, `image` the /shots path of the picture to embed, or
// [{ id, text }] for sites. A run asking again gets what it still holds first.
export async function claimEmbeds(run, body) {
  const { kind: k, limit } = checked(CLAIM, body);
  const { model, dims, pending } = KINDS[k];
  const items = await tx(async () => {
    await lockClaims();
    await exec("DELETE FROM operator_embeds WHERE expires_at <= @now", { now: now() });
    const taken = await all("SELECT id FROM operator_embeds WHERE kind = @k AND (run_id <> @run OR done_at IS NOT NULL)", { k, run });
    const rows = await pending(limit, taken.map((r) => r.id));
    for (const r of rows) {
      await exec(`INSERT INTO operator_embeds (kind, id, site_id, run_id, text_hash, expires_at) VALUES (@k, @id, @siteId, @run, @hash, @expires)
        ON CONFLICT (kind, id) DO UPDATE SET text_hash = excluded.text_hash, expires_at = excluded.expires_at`,
      { k, id: r.id, siteId: r.site_id ?? r.id, run, hash: r.hash ?? null, expires: inMs(HOLD_MS) });
    }
    return rows;
  });
  return { kind: k, model, dims, items: items.map((r) => (k === "sites" ? { id: r.id, text: r.text } : { id: r.id, image: `/shots/${r.path}` })) };
}

// Stores vectors, or for an image or text the model could not read its error
// (3 at most, then the row is left alone). All or nothing. Sending the same
// ones again changes nothing. Returns { stored, failed }: a vector whose
// site left public view or whose picture was replaced meanwhile is dropped and
// counted in neither.
export async function storeEmbeds(run, body) {
  const { kind: k, model, items } = checked(STORE, body);
  const want = KINDS[k];
  if (model !== want.model) throw refuse(422, "model", `Vectors of ${k} must be made by ${want.model}`);
  for (const { id, vector } of items) {
    if (!vector) continue;
    if (vector.length !== want.dims) throw refuse(422, "dims", `${id}: expected ${want.dims} numbers, got ${vector.length}`);
    if (Math.abs(Math.hypot(...vector) - 1) > 0.01) throw refuse(422, "norm", `${id}: not a unit-length vector`);
  }
  const out = { stored: 0, failed: 0 };
  await tx(async () => {
    for (const { id, vector = null, error = null } of items) {
      const row = await get("SELECT * FROM operator_embeds WHERE kind = @k AND id = @id AND run_id = @run AND expires_at > @now FOR UPDATE", { k, id, run, now: now() });
      if (!row) throw refuse(410, "expired", `${id} is not held by this run; claim again`);
      if (row.done_at) continue;
      // Captured again meanwhile: the row this vector was for is gone.
      if (k !== "sites" && !(await get(`SELECT 1 FROM ${k} WHERE id = @id`, { id }))) continue;
      const saved = k === "sites"
        ? await saveSiteVector({ id, hash: row.text_hash }, { vector, error })
        : await saveVector(k, { id, site_id: row.site_id }, { vector, error });
      if (saved) out[vector ? "stored" : "failed"]++;
      await exec("UPDATE operator_embeds SET done_at = @now WHERE kind = @k AND id = @id", { k, id, now: now() });
    }
  });
  return out;
}

// How many rows of each kind need a vector.
export async function embedQueueCounts() {
  const [sections, screens, sites] = await Promise.all([countPending("sections"), countPending("screens"), countPendingSites()]);
  return { sections, screens, sites };
}
