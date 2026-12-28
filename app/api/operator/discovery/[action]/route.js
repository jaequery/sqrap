import { jsonBody, notFound } from "../../../../../lib/admin";
import { operatorRoute } from "../../../../../lib/operator";
import { cursor, known } from "../../../../../lib/operator-discovery";

export const dynamic = "force-dynamic";

// For reading galleries without a database (lib/operator-discovery.js):
//   known   { domains, refs }  which of them some site already has
//   cursor  { name, page? }    where a paged gallery was left; `page` moves it
// What is found goes to POST /api/operator/sites.
const ACTIONS = { known, cursor };

export const POST = operatorRoute(async (request, { params }) => {
  const { action } = await params;
  if (!Object.hasOwn(ACTIONS, action)) return notFound();
  return ACTIONS[action](await jsonBody(request));
});
