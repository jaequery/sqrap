// The client side of the operator API (app/api/operator), for machines that
// hold only SQRAP_INGEST_TOKEN: scripts/agent-score.js, scripts/pipeline-cloud.js
// and scripts/retry-infra.js. Never imports lib/db.js.
//
// The token is read from the environment for each call, sent only to
// SQRAP_API_ORIGIN (default https://www.sqrap.com) and never printed or stored.
const TIMEOUT_MS = 90 * 1000;
const RETRIES = 3;

// What a call can fail with. `status` is null when Sqrap could not be reached
// at all; `code` and `problems` say why it refused (lib/operator-leases.js).
export class OperatorError extends Error {
  constructor(message, { status = null, fields = null } = {}) {
    super(message);
    this.status = status;
    this.code = fields?.code ?? null;
    this.problems = fields?.problems ?? null;
  }

  // Whether to let go of the site: Sqrap is unreachable or took it back. A 422
  // is about the one page that was sent.
  get abandon() {
    return this.status !== 422;
  }
}

export function origin() {
  let url;
  try {
    url = new URL(process.env.SQRAP_API_ORIGIN || "https://www.sqrap.com");
  } catch {
    throw new OperatorError("SQRAP_API_ORIGIN is not a URL");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new OperatorError("SQRAP_API_ORIGIN must be https");
  return url.origin;
}

export function token() {
  const value = process.env.SQRAP_INGEST_TOKEN?.trim();
  if (!value || /\s/.test(value)) throw new OperatorError("SQRAP_INGEST_TOKEN is not set; nothing was claimed");
  return value;
}

// One request to `path` on the origin, with the token. A lost connection or a
// 5xx is tried again: every call is safe to repeat with the same run id.
// Returns { status, type, bytes } for any answer below 500.
export async function request(method, path, { run, body, type } = {}) {
  for (let attempt = 1; ; attempt++) {
    let res, bytes, why;
    try {
      res = await fetch(`${origin()}${path}`, {
        method,
        // Never follow a redirect with the token.
        redirect: "error",
        headers: { Authorization: `Bearer ${token()}`, ...(run ? { "Sqrap-Run": run } : {}), ...(type ? { "Content-Type": type } : {}) },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      bytes = Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (err instanceof OperatorError) throw err;
      why = err.cause?.message || err.message;
    }
    if (bytes && res.status < 500) return { status: res.status, type: res.headers.get("content-type") ?? "", bytes };
    if (attempt === RETRIES) throw new OperatorError(`${origin()} did not answer (${why ?? res.status})`, { status: res?.status ?? null });
    await new Promise((resolve) => { setTimeout(resolve, attempt * 2000); });
  }
}

// One call of the API with a JSON body. Returns { status, data, error } or,
// for an image, { status, bytes }.
export async function call(run, method, route, body) {
  const res = await request(method, `/api/operator/${route}`, { run, body: body && JSON.stringify(body), type: body && "application/json" });
  if (res.type.startsWith("image/")) return { status: res.status, bytes: res.bytes };
  try {
    return { status: res.status, ...JSON.parse(res.bytes) };
  } catch {
    // The API answers JSON, except the plain 404 that hides it.
    throw new OperatorError(res.status === 404 ? `${origin()} refused the token (or has no such operator API)` : `${origin()} answered ${res.status} without JSON`, { status: res.status });
  }
}

// The same, for callers that treat every refusal as an error: returns the data.
export async function ask(run, method, route, body) {
  const { status, data, error } = await call(run, method, route, body);
  if (error) throw new OperatorError(error.message + (error.fields?.problems ? ` (${error.fields.problems.join("; ")})` : ""), { status, fields: error.fields });
  return data;
}
