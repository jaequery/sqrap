// The bearer token for Vercel AI Gateway, used by the judge (pipeline/judge/)
// when ANTHROPIC_API_KEY is unset. Embeddings run locally and never use it.
// Server only.
//
// AI_GATEWAY_API_KEY wins over the Vercel OIDC token when set. A stale key
// would then take every gateway call down although the OIDC token works, so
// when the gateway answers 401 to the key and an OIDC token is available (on
// Vercel, or VERCEL_OIDC_TOKEN from `vercel env pull`), rejectGatewayKey()
// switches this process to the OIDC token for good and logs that once.
import { getVercelOidcToken } from "@vercel/oidc";

// Long enough for a token refresh, short enough for an interactive call.
const OIDC_TIMEOUT_MS = 5000;

let keyRejected = false;

const oidcAvailable = () => !!(process.env.VERCEL || process.env.VERCEL_OIDC_TOKEN);

// Whether the next token is the API key (so a 401 may be the key's fault).
export const usingGatewayKey = () => !!process.env.AI_GATEWAY_API_KEY && !keyRejected;

// The token to send: the API key unless it was rejected, else the OIDC token
// (bounded, so a stuck refresh cannot hold a request).
export async function gatewayToken() {
  if (usingGatewayKey()) return process.env.AI_GATEWAY_API_KEY;
  let timer;
  try {
    return await Promise.race([
      getVercelOidcToken(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no Vercel OIDC token after ${OIDC_TIMEOUT_MS} ms`)), OIDC_TIMEOUT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// Called on a 401 from the gateway. Returns true when the call should be
// retried (the key was in use and the OIDC token can replace it).
export function rejectGatewayKey(where) {
  if (!usingGatewayKey() || !oidcAvailable()) return false;
  keyRejected = true;
  console.warn(`${where}: AI Gateway rejected AI_GATEWAY_API_KEY (401); using the Vercel OIDC token instead. Replace or remove the key.`);
  return true;
}
