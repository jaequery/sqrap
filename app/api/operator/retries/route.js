import { jsonBody } from "../../../../lib/admin";
import { applyRetries, planRetries } from "../../../../lib/infra-retries";
import { httpError, operatorRoute } from "../../../../lib/operator";

export const dynamic = "force-dynamic";

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

function limitOf(value) {
  const n = Number(value ?? DEFAULT_LIMIT);
  if (!Number.isInteger(n) || n < 1 || n > MAX_LIMIT) throw httpError(400, `limit must be 1 to ${MAX_LIMIT}`);
  return n;
}

// Sites that failed because of us (lib/infra-retries.js). GET ?limit= only
// lists which would be tried again, by reason; POST { apply: true, limit, id }
// does it, once per id.
export const GET = operatorRoute(async (request) => planRetries(limitOf(new URL(request.url).searchParams.get("limit") ?? undefined)));

export const POST = operatorRoute(async (request) => {
  const { apply, limit, id } = (await jsonBody(request)) ?? {};
  if (apply !== true) throw httpError(400, "Send { apply: true } to retry them; GET only lists them");
  if (!/^[\w-]{16,64}$/.test(id ?? "")) throw httpError(400, "Send an id: 16 to 64 random letters, digits, - or _, the same when repeating the request");
  return applyRetries(limitOf(limit), id);
});
