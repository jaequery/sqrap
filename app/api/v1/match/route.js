import { agentMatch, agentResponse, apiError, BadRequest, IMAGE_UPLOAD, imageFromBase64, MATCH_BRIEF_MAX, TooLarge } from "../../../../lib/agent-api";

export const dynamic = "force-dynamic";

// The largest JSON body: a base64 screenshot of IMAGE_UPLOAD.maxBytes, the
// brief and the options.
const MAX_BODY = Math.ceil(IMAGE_UPLOAD.maxBytes / 3) * 4 + MATCH_BRIEF_MAX * 4 + 16 * 1024;

// The JSON body, at most MAX_BODY bytes. Throws TooLarge or BadRequest.
async function readJson(request) {
  const type = request.headers.get("content-type") || "";
  if (!/^application\/json\b/i.test(type)) throw new BadRequest("Send a JSON body with Content-Type: application/json.");
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY) throw new TooLarge(`The body is too large: the image may be at most ${IMAGE_UPLOAD.maxBytes / 1024 / 1024} MB.`);
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new BadRequest("The body is not valid JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new BadRequest("The body must be a JSON object with a `brief`.");
  return body;
}

// Designs matching a free-text brief: a JSON body { brief, kind, pattern,
// section, industry, theme, style, platform, image, limit }. With `image` (a
// base64 screenshot) it counts as IMAGE_UPLOAD.calls calls against the key's
// daily quota.
export async function POST(request) {
  // A declared size over the limit is turned away before the quota is charged.
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY) {
    return apiError(413, "too_large", `The body is too large: the image may be at most ${IMAGE_UPLOAD.maxBytes / 1024 / 1024} MB.`);
  }
  // Read before the key check so an image is charged as an upload; a body
  // that cannot be read still answers 401 first when there is no key.
  let body = null;
  let error = null;
  try {
    body = await readJson(request);
  } catch (err) {
    error = err;
  }
  return agentResponse(request, "v1/match", (origin) => {
    if (error) throw error;
    const { image, ...input } = body;
    return agentMatch(origin, { ...input, image: image ? imageFromBase64(image) : null });
  }, { calls: body?.image ? IMAGE_UPLOAD.calls : 1 });
}
