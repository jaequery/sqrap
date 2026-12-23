// Embeddings behind find_similar ("more like this") and find_designs (match a
// free-text brief) in the agent API and the MCP server. Server only.
//
// Both run on this machine's CPU, with no key and no cost: image vectors
// (sections, home-page screens, uploaded screenshots) come from SigLIP
// (lib/siglip.js, 768 dims), text vectors (site documents, an agent's brief)
// from BGE small (lib/text-embed.js, 384 dims). The two spaces are separate:
// text vectors are only compared with text vectors, image vectors with image
// vectors.
//
// Stored image vectors live in `embeddings` (db/migrations/009, 018) and are made
// by pipeline/embed.js; one text vector per public site lives in
// `site_embeddings` (db/migrations/017, 023), made by pipeline/embed-sites.js. An
// uploaded screenshot or an agent's brief is embedded in memory and never stored.
import sharp from "sharp";
import { all, get, query, tx } from "./db.js";
import { EMBED_MODEL, TEXT_EMBED_MODEL } from "./embed-model.js";
import { SIGLIP_DIMS, siglipEmbed } from "./siglip.js";
import { TEXT_MODEL_DIMS, textEmbed } from "./text-embed.js";
import { publicSites, SCREEN_COLS, SECTION_EMBEDDED } from "./queries.js";
import { AGENT_IMAGE } from "./taxonomy.js";

export { EMBED_MODEL, TEXT_EMBED_MODEL };
// Image vectors (SigLIP) and text vectors (BGE small).
export const EMBED_DIMS = SIGLIP_DIMS;
export const TEXT_DIMS = TEXT_MODEL_DIMS;
// Images per SigLIP forward pass.
export const EMBED_BATCH = 16;

// Embeddings could not be made: callers answer it as "unavailable right now".
// The local models are always configured, so this only marks a real failure
// (see EmbeddingsUnavailable), and a model that cannot load at all.
export class EmbeddingsDisabled extends Error {
  constructor(message = "Embeddings are unavailable") {
    super(message);
  }
}

// A query could not be embedded in time (a cold model load past the budget, a
// failed load). Callers answer it like EmbeddingsDisabled.
export class EmbeddingsUnavailable extends EmbeddingsDisabled {
  constructor(cause) {
    super(`Could not embed the query: ${cause?.message || cause}`);
    this.cause = cause;
  }
}

// Runs `work` (a promise), rejecting as soon as `signal` aborts: the forward
// pass (or a cold model load) in progress runs to its end in the background,
// so the caller gets its answer within its budget and the next call finds the
// model loaded.
async function within(work, signal) {
  if (!signal) return work;
  work.catch(() => {});
  let stop;
  const aborted = new Promise((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
  });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

// Embeds images (Buffers, e.g. agent tiles) with SigLIP on this machine.
// Returns { vectors, cost }: one EMBED_DIMS vector per image, in order, and a
// cost of 0 (kept so callers can total it). `signal` stops before the work
// starts and, when it aborts later, rejects at once (see within()).
export async function embedImages(images, { signal } = {}) {
  signal?.throwIfAborted();
  return { vectors: await within(siglipEmbed(images), signal), cost: 0 };
}

// Embeds texts with BGE small on this machine, for comparing with other text
// vectors (site_embeddings), never with image vectors. `inputType` is
// "search_query" for a query (an agent's brief) or "search_document" for what is
// searched (a site's description, pipeline/embed-sites.js). Returns
// { vectors, cost } with a cost of 0; `signal` works as in embedImages. A model
// that cannot load throws EmbeddingsDisabled.
export async function embedTexts(texts, { signal, inputType = "search_query" } = {}) {
  signal?.throwIfAborted();
  try {
    return { vectors: await within(textEmbed(texts, { query: inputType === "search_query" }), signal), cost: 0 };
  } catch (err) {
    if (err.modelLoad) throw Object.assign(new EmbeddingsDisabled(err.message), { cause: err });
    throw err;
  }
}

// pgvector's text form of a vector, for a `@vec::vector` parameter.
export const vectorText = (v) => `[${v.join(",")}]`;

// An uploaded screenshot as the WebP an agent tile would be: at most the desktop
// agent width, cut to the top AGENT_IMAGE.maxHeight. Null when it is not an image.
export async function normalizeUpload(buf) {
  let meta;
  try {
    meta = await sharp(buf, { limitInputPixels: 50e6 }).metadata();
  } catch {
    return null;
  }
  if (!meta.width || !meta.height) return null;
  // EXIF orientations 5–8 swap width and height.
  const [w, h] = (meta.orientation ?? 1) >= 5 ? [meta.height, meta.width] : [meta.width, meta.height];
  const width = Math.min(AGENT_IMAGE.width.desktop, w);
  const height = Math.max(1, Math.round((h * width) / w));
  try {
    let img = sharp(buf, { limitInputPixels: 50e6 }).rotate().resize({ width });
    if (height > AGENT_IMAGE.maxHeight) img = img.extract({ left: 0, top: 0, width, height: AGENT_IMAGE.maxHeight });
    return await img.webp({ quality: 82 }).toBuffer();
  } catch {
    return null;
  }
}

/* ---------- Similarity ---------- */

// The stored vector (pgvector text) of a section or screen of a public site:
// { id, site_id, kind, home, embedding } with a null embedding when it has none yet,
// or null when no public section or screen has that id.
export async function embeddingOf(id) {
  const params = { id: String(id), model: EMBED_MODEL };
  const pub = publicSites(params);
  return (await get(`
    SELECT x.id, x.site_id, 'sections' AS kind, true AS home, e.embedding::text AS embedding
    FROM sections x JOIN sites s ON s.id = x.site_id LEFT JOIN embeddings e ON e.id = x.id AND e.model = @model
    WHERE x.id = @id AND ${pub}
    UNION ALL
    SELECT sc.id, sc.site_id, 'screens' AS kind, coalesce(p.path = '/', false) AS home, e.embedding::text AS embedding
    FROM screens sc JOIN sites s ON s.id = sc.site_id LEFT JOIN pages p ON p.id = sc.page_id
    LEFT JOIN embeddings e ON e.id = sc.id AND e.model = @model
    WHERE sc.id = @id AND ${pub}
    LIMIT 1`, params)) ?? null;
}

let iterative = null;
// pgvector 0.8 can keep scanning the HNSW index until enough rows pass the
// filters; older versions return fewer rows instead.
async function hasIterativeScan() {
  if (iterative == null) {
    const v = (await get("SELECT extversion FROM pg_extension WHERE extname = 'vector'"))?.extversion || "0";
    const [major, minor] = v.split(".").map(Number);
    iterative = major > 0 || minor >= 8;
  }
  return iterative;
}

const SELECT = {
  sections: `SELECT x.*, sc.platform, p.pattern, p.path, p.url AS page_url, s.domain, s.name AS site_name, ${SECTION_EMBEDDED},
      1 - (e.embedding <=> @vec::vector) AS similarity
    FROM embeddings e JOIN sections x ON x.id = e.section_id JOIN screens sc ON sc.id = x.screen_id
    JOIN sites s ON s.id = x.site_id LEFT JOIN pages p ON p.id = sc.page_id`,
  screens: `SELECT ${SCREEN_COLS}, 1 - (e.embedding <=> @vec::vector) AS similarity
    FROM embeddings e JOIN screens sc ON sc.id = e.screen_id JOIN sites s ON s.id = sc.site_id
    LEFT JOIN pages p ON p.id = sc.page_id`,
};

// The `limit` public sections or screens (`kind`) nearest to vector `vec`
// (pgvector text), most similar first, as raw rows with a `similarity` (cosine,
// 1 is identical). Optional filters: section `type`, `platform`, and a site to
// leave out (`excludeSite`, the site the query item comes from).
export async function nearest(vec, { kind = "sections", type = "", platform = "", excludeSite = null, limit = 12 } = {}) {
  const params = { vec, limit, model: EMBED_MODEL };
  const where = ["e.embedding IS NOT NULL", "e.model = @model", publicSites(params)];
  if (excludeSite) { params.excludeSite = excludeSite; where.push("e.site_id <> @excludeSite"); }
  if (platform) { params.platform = platform; where.push("sc.platform = @platform"); }
  if (type && kind === "sections") { params.type = type; where.push("x.type = @type"); }
  if (type && kind === "screens") { params.type = type; where.push("EXISTS (SELECT 1 FROM sections fx WHERE fx.screen_id = sc.id AND fx.type = @type)"); }
  const iterate = await hasIterativeScan();
  const rows = await tx(async () => {
    await query("SET LOCAL hnsw.ef_search = 100", []);
    if (iterate) await query("SET LOCAL hnsw.iterative_scan = relaxed_order", []);
    return all(`${SELECT[kind]} WHERE ${where.join(" AND ")} ORDER BY e.embedding <=> @vec::vector LIMIT @limit`, params);
  });
  // relaxed_order may return a near neighbour slightly out of order.
  return rows.map((r) => ({ ...r, similarity: Number(r.similarity) })).sort((a, b) => b.similarity - a.similarity);
}

// "More like this" for the public section or screen `id`, by its stored vector
// (no embedding call): { ref, kind, rows }, where `rows` are the nearest
// sections or screens (`kind`, defaulting to the kind of `id`) of other public
// sites, as raw rows (see nearest()). `ref` is null when `id` is not a public
// section or screen, and `rows` null when it has no embedding. Shared by the
// agent API's find_similar and the browse API's /api/similar.
export async function nearestToId(id, { kind = "", type = "", platform = "", limit = 12 } = {}) {
  const ref = await embeddingOf(id);
  if (!ref?.embedding) return { ref, kind: kind || ref?.kind || "sections", rows: null };
  kind ||= ref.kind;
  const rows = await nearest(ref.embedding, { kind, type, platform, excludeSite: ref.site_id, limit });
  return { ref, kind, rows };
}

// The row of `ref` (from embeddingOf, with an embedding) in the shape nearest()
// returns, for showing the query item itself. Undefined when it has gone.
export function similarSource(ref) {
  const params = { vec: ref.embedding, id: ref.id, model: EMBED_MODEL };
  return get(`${SELECT[ref.kind]} WHERE e.id = @id AND e.model = @model AND ${publicSites(params)}`, params);
}
