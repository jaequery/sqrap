// Image embeddings on this machine's CPU with SigLIP base (patch16, 224 px,
// fp16 weights), through transformers.js and onnxruntime-node: no API, no cost
// per image. Server only.
//
// Before this, images went to cohere/embed-v4.0 through AI Gateway's
// OpenAI-compatible /embeddings endpoint as data-URI strings, which it embedded
// (and billed) as text: the vectors carried no visual meaning.
//
// The weights (~180 MB) download from the Hugging Face hub on first use into
// SIGLIP_CACHE_DIR (default: /tmp/siglip on Vercel, transformers.js's own cache
// elsewhere) and stay loaded for the life of the process. About 0.3 s per image
// on one CPU core.
import sharp from "sharp";

export const SIGLIP_MODEL = "Xenova/siglip-base-patch16-224";
export const SIGLIP_DIMS = 768;
const DTYPE = "fp16";

let loading = null;

// transformers.js, with the hub cache both local models share (SigLIP and the
// text model in lib/text-embed.js): SIGLIP_CACHE_DIR, /tmp/siglip on Vercel.
export async function transformers() {
  const tf = await import("@huggingface/transformers");
  const cacheDir = process.env.SIGLIP_CACHE_DIR || (process.env.VERCEL ? "/tmp/siglip" : null);
  if (cacheDir) tf.env.cacheDir = cacheDir;
  tf.env.allowLocalModels = false;
  return tf;
}

async function load() {
  const tf = await transformers();
  const [processor, model] = await Promise.all([
    tf.AutoProcessor.from_pretrained(SIGLIP_MODEL),
    tf.SiglipVisionModel.from_pretrained(SIGLIP_MODEL, { dtype: DTYPE, device: "cpu" }),
  ]);
  return { tf, processor, model };
}

// The loaded model, once per process. A failed load is forgotten, so the next
// call tries again.
function siglip() {
  loading ??= load().catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}

// Unit-length SigLIP vectors (arrays of SIGLIP_DIMS numbers) for images
// (Buffers in any format sharp reads), in order. Transparent pixels go on white;
// the processor squeezes each image to 224 × 224.
export async function siglipEmbed(images) {
  if (!images.length) return [];
  const { tf, processor, model } = await siglip();
  const raws = await Promise.all(images.map(async (buf) => {
    let decoded;
    try {
      decoded = await sharp(buf, { limitInputPixels: 50e6 }).flatten({ background: "#ffffff" }).removeAlpha()
        .raw().toBuffer({ resolveWithObject: true });
    } catch (err) {
      // The image itself is bad: 422 marks it like a refused input (pipeline/embed.js).
      throw Object.assign(new Error(`Could not decode the image: ${err.message}`), { status: 422 });
    }
    const { data, info } = decoded;
    return new tf.RawImage(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height, 3);
  }));
  const inputs = await processor(raws);
  const { pooler_output: out } = await model(inputs);
  const [n, dims] = out.dims;
  if (n !== images.length || dims !== SIGLIP_DIMS) throw new Error(`SigLIP returned ${n}×${dims}, expected ${images.length}×${SIGLIP_DIMS}`);
  const data = out.data;
  return Array.from({ length: n }, (_, i) => {
    const v = Array.from(data.subarray(i * dims, (i + 1) * dims), Number);
    const norm = Math.hypot(...v) || 1;
    return v.map((x) => x / norm);
  });
}

// Frees the loaded model (ONNX session memory, a few hundred MB). The cron
// route calls it after its embedding step, so the captures that follow (two
// Chromium pages with full-page screenshots in 3 GB) do not run out of memory.
// The next siglipEmbed loads it again from the on-disk cache.
export async function releaseSiglip() {
  const current = loading;
  loading = null;
  if (!current) return;
  try {
    const { model } = await current;
    await model.dispose();
  } catch {
    // A failed load holds nothing.
  }
}
