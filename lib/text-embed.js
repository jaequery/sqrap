// Text embeddings on this machine's CPU with BGE small (English v1.5, int8
// ONNX weights), through transformers.js and onnxruntime-node, like SigLIP
// (lib/siglip.js): no API, no key, no cost per text. Used for an agent's brief
// at request time (find_designs, lib/agent-api.js) and for site documents in
// the pipeline (pipeline/embed-sites.js). Server only.
//
// Before this, text went to cohere/embed-v4.0 through AI Gateway, which costs
// money and refused the free tier.
//
// The weights (~34 MB) download from the Hugging Face hub on first use into the
// cache SigLIP uses (SIGLIP_CACHE_DIR, /tmp/siglip on Vercel) and stay loaded
// for the life of the process (about 3 s cold on a fresh download). A short
// brief takes a few milliseconds.
import { transformers } from "./siglip.js";

export const TEXT_MODEL = "Xenova/bge-small-en-v1.5";
export const TEXT_MODEL_DIMS = 384;
const DTYPE = "q8";
// BGE embeds a search query with this instruction in front; documents go in as they are.
const QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";
// Texts per forward pass: padding makes a pass as long as its longest text.
const BATCH = 16;

let loading = null;

// The loaded pipeline, once per process. A failed load (no network for the
// first download, a broken cache) is forgotten, so the next call tries again.
function model() {
  loading ??= (async () => {
    const tf = await transformers();
    return tf.pipeline("feature-extraction", TEXT_MODEL, { dtype: DTYPE, device: "cpu" });
  })().catch((err) => {
    loading = null;
    throw Object.assign(new Error(`Could not load ${TEXT_MODEL}: ${err.message}`), { modelLoad: true, cause: err });
  });
  return loading;
}

// Unit-length vectors (arrays of TEXT_MODEL_DIMS numbers) for `texts`, in
// order. `query` marks them as search queries (a brief) rather than documents
// that are searched (a site's text). Texts past the model's 512 tokens are cut.
export async function textEmbed(texts, { query = false } = {}) {
  if (!texts.length) return [];
  const extract = await model();
  const out = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH).map((t) => (query ? QUERY_PREFIX : "") + String(t));
    const res = await extract(batch, { pooling: "cls", normalize: true });
    const [n, dims] = res.dims;
    if (n !== batch.length || dims !== TEXT_MODEL_DIMS) throw new Error(`${TEXT_MODEL} returned ${n}×${dims}, expected ${batch.length}×${TEXT_MODEL_DIMS}`);
    for (let j = 0; j < n; j++) out.push(Array.from(res.data.subarray(j * dims, (j + 1) * dims), Number));
  }
  if (!out.every((v) => v.every(Number.isFinite))) throw new Error(`${TEXT_MODEL} returned a vector that is not finite`);
  return out;
}
