import { getPublicBoard } from "../../../../../lib/db";
import { querySharedBoard } from "../../../../../lib/queries";
import { fail, ok } from "../../../../../lib/auth";

export const dynamic = "force-dynamic";

// A public board for anyone, signed in or not: its name, the owner's display
// name when they set one (never the email) and its public sites and pages. A
// private, deleted or unknown board is the same 404.
export async function GET(request, { params }) {
  const { shareId } = await params;
  try {
    const board = /^[\w-]{12,64}$/.test(shareId || "") ? await getPublicBoard(shareId) : null;
    if (!board) return fail(404, "That board does not exist or is private");
    return ok(await querySharedBoard(board));
  } catch (err) {
    console.error(err);
    return fail(503, "Boards are unavailable right now");
  }
}
