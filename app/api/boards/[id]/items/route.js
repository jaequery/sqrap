import { BOARD_ITEMS_MAX, deleteBoardItem, getOwnBoard, insertBoardItem } from "../../../../../lib/db";
import { likeTargetOf } from "../../../../../lib/queries";
import { fail, ok, readJson, sameOrigin, sessionUser } from "../../../../../lib/auth";
import { validId } from "../../../../../lib/boards";
import { PLATFORMS } from "../../../../../lib/taxonomy";

export const dynamic = "force-dynamic";

// Adds a site, or one page on one platform, to a board or takes it off:
// { siteId, pageId?, platform?, add } → { target, add }. Adding to a board does
// not like the design; boards and Liked are separate.
export async function POST(request, { params }) {
  if (!sameOrigin(request)) return fail(403, "Cross-site requests are not allowed");
  const body = await readJson(request);
  if (!body) return fail(400, "Send the request as JSON");
  const { siteId, pageId = null, platform = null, add } = body;
  const pageOk = pageId == null ? platform == null : validId(pageId) && PLATFORMS.some((p) => p.id === platform);
  if (typeof add !== "boolean" || !validId(siteId) || !pageOk) return fail(400, "Say which site or page to add, and whether to add it");
  const { id } = await params;
  try {
    const user = await sessionUser(request);
    if (!user) return fail(401, "Sign in to change your boards");
    const board = validId(id) ? await getOwnBoard(user.id, id) : null;
    if (!board) return fail(404, "That board does not exist");
    // Removing needs only the key, so it also clears designs that left the library.
    if (!add) {
      const target = pageId ? `page:${pageId}:${platform}` : `site:${siteId}`;
      await deleteBoardItem(board.id, target);
      return ok({ target, add: false });
    }
    const t = await likeTargetOf({ siteId, pageId, platform });
    if (!t) return fail(404, "That design is not in the library");
    const added = await insertBoardItem({ boardId: board.id, ...t });
    if (added === null) return fail(404, "That board does not exist");
    if (!added) return fail(409, `A board holds up to ${BOARD_ITEMS_MAX} designs. Start another board.`);
    return ok({ target: t.target, add: true });
  } catch (err) {
    console.error(err);
    return fail(500, "Could not change the board. Try again later.");
  }
}
