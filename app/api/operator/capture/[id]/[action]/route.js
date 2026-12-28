import { jsonBody, notFound } from "../../../../../../lib/admin";
import { operatorRoute } from "../../../../../../lib/operator";
import { checkCapture, failCapture, finishCapture, grantUploads, releaseCapture, savePage } from "../../../../../../lib/operator-capture";
import { runOf } from "../../../../../../lib/operator-leases";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// What the holder of a claimed site can do with it (lib/operator-capture.js):
//   check    { url? }                     before each page load: not opted out; renews the claim
//   uploads  { files: [{ name, size }] }  permission to upload one page's images
//   pages    { dir, page }                stores a captured page
//   done     { paths, skipped }           ends an approved site's subpages
//   failed   { code, message, finalUrl? } the site could not be captured
//   release  {}                           gives the site back untouched
const ACTIONS = { check: checkCapture, uploads: grantUploads, pages: savePage, done: finishCapture, failed: failCapture, release: releaseCapture };

export const POST = operatorRoute(async (request, { params }) => {
  const { id, action } = await params;
  if (!Object.hasOwn(ACTIONS, action)) return notFound();
  return ACTIONS[action]({ id, run: runOf(request), body: await jsonBody(request) });
});
