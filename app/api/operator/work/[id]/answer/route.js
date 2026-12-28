import { jsonBody } from "../../../../../../lib/admin";
import { httpError, operatorRoute } from "../../../../../../lib/operator";
import { runOf } from "../../../../../../lib/operator-leases";
import { answerWork } from "../../../../../../lib/operator-work";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Hands in the answer to a claimed item. Body: { answer: { … } }, matching the
// item's schema. 422 with `fields: { problems, attemptsLeft }` for an invalid
// one; 404, 409 or 410 (`fields.code`) when the run does not hold the item.
export const POST = operatorRoute(async (request, { params }) => {
  const run = runOf(request);
  const body = await jsonBody(request);
  if (body?.answer === undefined) throw httpError(400, "Send { answer: { … } }");
  const verdict = await answerWork({ id: (await params).id, run, answer: body.answer });
  if (verdict.accepted) return verdict;
  throw httpError(422, "The answer is not valid", { problems: verdict.problems, attemptsLeft: verdict.attemptsLeft });
});
