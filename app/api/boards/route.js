import { BOARD_NAME_MAX, BOARDS_MAX, insertBoard } from "../../../lib/db";
import { queryBoards } from "../../../lib/queries";
import { fail, ok, readJson, sameOrigin, sessionUser } from "../../../lib/auth";
import { boardName, boardTarget } from "../../../lib/boards";

export const dynamic = "force-dynamic";

// The signed-in account's boards, last changed first. With ?target= (a like-style
// key, "site:<id>" or "page:<page id>:<platform>") each board says whether it holds it.
export async function GET(request) {
  try {
    const user = await sessionUser(request);
    if (!user) return fail(401, "Sign in to see your boards");
    const target = boardTarget(new URL(request.url).searchParams.get("target"));
    return ok({ boards: await queryBoards(user.id, target), max: BOARDS_MAX });
  } catch (err) {
    console.error(err);
    return fail(503, "Boards are unavailable right now");
  }
}

// Creates a board: { name } → the board.
export async function POST(request) {
  if (!sameOrigin(request)) return fail(403, "Cross-site requests are not allowed");
  const body = await readJson(request);
  if (!body) return fail(400, "Send the request as JSON");
  const name = boardName(body.name);
  if (!name) return fail(400, `Give the board a name of 1 to ${BOARD_NAME_MAX} characters`, { name: `Use 1 to ${BOARD_NAME_MAX} characters` });
  try {
    const user = await sessionUser(request);
    if (!user) return fail(401, "Sign in to create boards");
    const board = await insertBoard({ userId: user.id, name });
    if (!board) return fail(409, `You can have up to ${BOARDS_MAX} boards. Delete one first.`);
    return ok({ board: { id: board.id, name: board.name, isPublic: board.is_public, shareId: board.share_id, createdAt: board.created_at, updatedAt: board.updated_at, count: 0, cover: null } }, { status: 201 });
  } catch (err) {
    console.error(err);
    return fail(500, "Could not create the board. Try again later.");
  }
}
