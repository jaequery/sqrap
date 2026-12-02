import { BOARD_NAME_MAX, deleteBoard, getOwnBoard, updateBoard } from "../../../../lib/db";
import { queryBoards, queryOwnBoard } from "../../../../lib/queries";
import { fail, ok, readJson, sameOrigin, sessionUser } from "../../../../lib/auth";
import { boardName, validId } from "../../../../lib/boards";

export const dynamic = "force-dynamic";

// Someone else's board, a deleted one and a made-up id all answer the same 404,
// so nobody learns whether a private board exists.
const missing = () => fail(404, "That board does not exist");

// One of the signed-in account's boards with its public sites and pages.
export async function GET(request, { params }) {
  const { id } = await params;
  try {
    const user = await sessionUser(request);
    if (!user) return fail(401, "Sign in to see your boards");
    const board = validId(id) ? await getOwnBoard(user.id, id) : null;
    if (!board) return missing();
    return ok(await queryOwnBoard(board));
  } catch (err) {
    console.error(err);
    return fail(503, "Boards are unavailable right now");
  }
}

// Renames a board or makes it public or private: { name?, isPublic? } → the board.
export async function PATCH(request, { params }) {
  if (!sameOrigin(request)) return fail(403, "Cross-site requests are not allowed");
  const body = await readJson(request);
  if (!body) return fail(400, "Send the request as JSON");
  const patch = {};
  if (body.name !== undefined) {
    patch.name = boardName(body.name);
    if (!patch.name) return fail(400, `Give the board a name of 1 to ${BOARD_NAME_MAX} characters`, { name: `Use 1 to ${BOARD_NAME_MAX} characters` });
  }
  if (body.isPublic !== undefined) {
    if (typeof body.isPublic !== "boolean") return fail(400, "Say whether the board is public");
    patch.isPublic = body.isPublic;
  }
  if (!Object.keys(patch).length) return fail(400, "Send a new name or isPublic");
  const { id } = await params;
  try {
    const user = await sessionUser(request);
    if (!user) return fail(401, "Sign in to change your boards");
    if (!validId(id) || !(await updateBoard(user.id, id, patch))) return missing();
    const board = (await queryBoards(user.id)).find((b) => b.id === id);
    return board ? ok({ board }) : missing();
  } catch (err) {
    console.error(err);
    return fail(500, "Could not change the board. Try again later.");
  }
}

// Deletes a board and its items (never the sites or likes). Takes a JSON body ({}).
export async function DELETE(request, { params }) {
  if (!sameOrigin(request)) return fail(403, "Cross-site requests are not allowed");
  if (!(await readJson(request))) return fail(400, "Send the request as JSON");
  const { id } = await params;
  try {
    const user = await sessionUser(request);
    if (!user) return fail(401, "Sign in to change your boards");
    if (!validId(id) || !(await deleteBoard(user.id, id))) return missing();
    return ok({});
  } catch (err) {
    console.error(err);
    return fail(500, "Could not delete the board. Try again later.");
  }
}
