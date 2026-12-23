// Embeddings behind find_similar ("more like this") and find_designs (match a
// free-text brief) in the agent API and the MCP server. Server only.
//
// Image vectors (sections, home-page screens, uploaded screenshots) come from
// SigLIP run locally (lib/siglip.js, 768 dims, free). Text vectors (site
// documents, an agent's brief) come from cohere/embed-v4.0 (512 dims) through
// Vercel AI Gateway's OpenAI-compatible /embeddings endpoint, authenticated like
// the judge (pipeline/judge/): AI_GATEWAY_API_KEY, or the Vercel OIDC token
// (automatic on Vercel, pulled into .env.local by `vercel env pull`); a key the
// gateway refuses falls back to the OIDC token (lib/gateway-auth.js).
// AI_GATEWAY_BASE_URL points it elsewhere, e.g. at a local stub. The two spaces
// are separate: text vectors are only compared with text vectors, image vectors
// with image vectors.
//
// Stored image vectors live in `embeddings` (db/migrations/009, 018) and are made
// by pipeline/embed.js; one text vector per public site lives in
// `site_embeddings` (db/migrations/017), made by pipeline/embed-sites.js. An
// uploaded screenshot or an agent's brief is embedded in memory and never stored.
import sharp from "sharp";
import { all, get, query, tx } from "./db.js";
import { gatewayToken, rejectGatewayKey } from "./gateway-auth.js";
import { EMBED_MODEL, TEXT_EMBED_MODEL } from "./embed-model.js";
import { SIGLIP_DIMS, siglipEmbed } from "./siglip.js";
import { publicSites, SCREEN_COLS, SECTION_EMBEDDED } from "./queries.js";
import { AGENT_IMAGE } from "./taxonomy.js";

export { EMBED_MODEL, TEXT_EMBED_MODEL };
// Image vectors (SigLIP) and text vectors (Cohere).
export const EMBED_DIMS = SIGLIP_DIMS;
export const TEXT_DIMS = 512;
// Images per SigLIP forward pass.
export const EMBED_BATCH = 16;
const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1";

// Text embeddings need AI Gateway credentials; image embeddings run locally and
// are always available.
export const embeddingsEnabled = () =>
  !!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL);

export class EmbeddingsDisabled extends Error {
  constructor() {
    super("No AI Gateway credentials (AI_GATEWAY_API_KEY or a Vercel OIDC token); embeddings are disabled");
  }
}

// The gateway could not embed a query (an outage, or it refused the call).
// Callers answer it like EmbeddingsDisabled: the search is unavailable.
export class EmbeddingsUnavailable extends EmbeddingsDisabled {
  constructor(cause) {
    super();
    this.message = `Could not embed the query: ${cause?.message || cause}`;
    this.cause = cause;
  }
}

// Waits `ms`, or rejects as soon as `signal` aborts.
const sleep = (ms, signal) => new Promise((resolve, reject) => {
  signal?.throwIfAborted();
  const done = () => { signal?.removeEventListener("abort", stop); resolve(); };
  const timer = setTimeout(done, ms);
  const stop = () => { clearTimeout(timer); reject(signal.reason); };
  signal?.addEventListener("abort", stop, { once: true });
});

// One attempt's own limit, for batch callers without a signal of their own.
const ATTEMPT_MS = 60 * 1000;

// USD per 1M input tokens of text (briefs, site documents), for when the
// gateway reports no cost.
const TEXT_PRICE_PER_M = 0.12;

// One /embeddings call for `input` (strings of text).
// Returns { vectors, cost }: one TEXT_DIMS vector per input, in order, and the
// call's cost in USD (`pricePerM` per 1M tokens when the gateway reports none).
// `inputType` is Cohere's input_type, passed through as providerOptions.cohere
// (the AI SDK's Cohere provider defaults to search_query). Retries 429 and 5xx
// twice, and a 401 to a stale AI_GATEWAY_API_KEY once with the OIDC token
// (lib/gateway-auth.js). `signal` bounds the whole call, retries and their
// waits included: an interactive caller passes its budget (lib/agent-api.js).
async function embedInputs(input, { signal, pricePerM, inputType } = {}) {
  if (!input.length) return { vectors: [], cost: 0 };
  if (!embeddingsEnabled()) throw new EmbeddingsDisabled();
  const base = (process.env.AI_GATEWAY_BASE_URL || GATEWAY_URL).replace(/\/$/, "");
  const body = JSON.stringify({
    model: TEXT_EMBED_MODEL,
    input,
    dimensions: TEXT_DIMS,
    encoding_format: "float",
    ...(inputType ? { providerOptions: { cohere: { inputType } } } : {}),
  });
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    const token = await gatewayToken();
    const res = await fetch(`${base}/embeddings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(ATTEMPT_MS)]) : AbortSignal.timeout(ATTEMPT_MS),
      cache: "no-store",
    });
    if (res.status === 401 && rejectGatewayKey("embeddings")) {
      await res.body?.cancel();
      attempt--;
      continue;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await res.body?.cancel();
      await sleep(1000 * 2 ** attempt, signal);
      continue;
    }
    if (!res.ok) {
      const err = new Error(`AI Gateway answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
      err.status = res.status;
      throw err;
    }
    const json = await res.json();
    const vectors = [...(json.data || [])].sort((a, b) => a.index - b.index).map((d) => d.embedding);
    if (vectors.length !== input.length || !vectors.every((v) => Array.isArray(v) && v.length === TEXT_DIMS && v.every(Number.isFinite))) {
      throw new Error(`AI Gateway sent ${vectors.length} embeddings for ${input.length} inputs, not all ${TEXT_DIMS}-dim`);
    }
    const reported = Number(json.providerMetadata?.gateway?.cost);
    const cost = Number.isFinite(reported) ? reported : ((json.usage?.total_tokens ?? json.usage?.prompt_tokens ?? 0) * pricePerM) / 1e6;
    return { vectors, cost };
  }
}

// Embeds images (Buffers, e.g. agent tiles) with SigLIP on this machine.
// Returns { vectors, cost }: one EMBED_DIMS vector per image, in order, and a
// cost of 0 (kept so callers can total it). `signal` stops before the work
// starts and, when it aborts later, rejects at once: the forward pass (or a
// cold model load) in progress runs to its end in the background, so the
// caller gets its answer within its budget and the next call finds the model loaded.
export async function embedImages(images, { signal } = {}) {
  signal?.throwIfAborted();
  const work = siglipEmbed(images);
  if (!signal) return { vectors: await work, cost: 0 };
  work.catch(() => {});
  let stop;
  const aborted = new Promise((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
  });
  try {
    return { vectors: await Promise.race([work, aborted]), cost: 0 };
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

// Embeds texts with Cohere through AI Gateway, for comparing with other text
// vectors (site_embeddings), never with image vectors. `inputType` is
// "search_query" for a query (an agent's brief) or "search_document" for what is
// searched (a site's description, pipeline/embed-sites.js). Returns { vectors, cost }.
export function embedTexts(texts, { signal, inputType = "search_query" } = {}) {
  return embedInputs(texts, { signal, pricePerM: TEXT_PRICE_PER_M, inputType });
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
