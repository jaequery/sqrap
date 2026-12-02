import { after } from "next/server";
import { clientIp, crossOrigin, fail, limited, ok, readJson, sameOrigin, sendVerification, sessionUser, tooMany } from "../../../../../lib/auth";
import { emailEnabled, linkOrigin } from "../../../../../lib/email";

export const dynamic = "force-dynamic";

const HOUR = 60 * 60 * 1000;

// Signed in: emails a fresh verify link to the caller's own address, when it
// has a password and is not verified yet.
export async function POST(request) {
  if (!emailEnabled(request)) return fail(404, "Email verification is not available right now");
  if (!sameOrigin(request)) return crossOrigin();
  if (!(await readJson(request))) return fail(400, "Send the request as JSON");
  let user;
  try {
    user = await sessionUser(request);
  } catch (err) {
    console.error(err);
    return fail(503, "Accounts are unavailable right now");
  }
  if (!user) return fail(401, "Sign in first");
  if (user.email_verified_at) return ok({ sent: false, emailVerified: true });
  if (!user.has_password) return ok({ sent: false });
  if (limited(`verify-resend:ip:${clientIp(request.headers)}`, 10, HOUR) || limited(`verify-resend:user:${user.id}`, 3, HOUR)) return tooMany();
  const origin = linkOrigin(request);
  after(() => sendVerification(origin, user).catch((err) => console.error("verification email failed:", err)));
  return ok({ sent: true });
}
