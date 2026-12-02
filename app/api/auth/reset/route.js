import { LINK_EXPIRED, clientIp, crossOrigin, fail, limited, ok, passwordProblem, publicUser, readJson, resetPassword, sameOrigin, startSession, tooMany } from "../../../../lib/auth";

export const dynamic = "force-dynamic";

// Public: sets a new password with the token from a reset email. The token works
// once and for an hour; on success every other session of the account ends and
// the caller is signed in with a new one.
export async function POST(request) {
  if (!sameOrigin(request)) return crossOrigin();
  if (limited(`reset:${clientIp(request.headers)}`, 20, 15 * 60 * 1000)) return tooMany();
  const body = await readJson(request);
  if (!body) return fail(400, "Send the form as JSON");
  const password = passwordProblem(body.password, { strict: true });
  if (password) return fail(400, "Check the highlighted fields", { password });
  try {
    const user = await resetPassword(body.token, body.password);
    if (!user) return fail(400, LINK_EXPIRED);
    return ok({ user: publicUser(user) }, { headers: { "Set-Cookie": await startSession(request, user.id) } });
  } catch (err) {
    console.error(err);
    return fail(500, "Could not set the password. Try again later.");
  }
}
