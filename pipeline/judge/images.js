// Turns a captured WebP shot (lib/shots.js) into what the judge sees: a JPEG, at
// most 1568px on the long edge (larger images are downscaled by the API anyway
// and only cost more tokens).
import sharp from "sharp";
import { readShot } from "../../lib/shots.js";

const MAX_EDGE = 1568;

export async function judgeImage(relPath) {
  // A store that does not answer is not the site's fault, unlike a missing shot.
  const shot = await readShot(relPath).catch((err) => { throw Object.assign(err, { code: "shot_unavailable" }); });
  if (!shot) throw new Error(`missing shot ${relPath}`);
  return sharp(shot)
    .resize(MAX_EDGE, MAX_EDGE, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85 })
    .toBuffer();
}

// A request's content (./index.js) with its shots ({ type: "shot", path })
// loaded as Claude image blocks.
export async function loadContent(content) {
  const blocks = [];
  for (const block of content) {
    blocks.push(block.type !== "shot" ? block
      : { type: "image", source: { type: "base64", media_type: "image/jpeg", data: (await judgeImage(block.path)).toString("base64") } });
  }
  return blocks;
}
