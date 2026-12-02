import { after } from "next/server";
import { clientIp, crossOrigin, fail, limited, normalizeEmail, ok, readJson, sameOrigin, sendPasswordReset, tooMany, validEmail } from "../../../../lib/auth";
import { emailEnabled, linkOrigin } from "../../../../lib/email";

export const dynamic = "force-dynamic";

const HOUR = 60 * 60 * 1000;

// Public: emails a password reset link. The answer is the same 200 whether the
// address has a password account, a Google-only account or none: the lookup and
// the send run after the response (sendPasswordReset in lib/auth.js), so
// neither the body nor the timing says which. Limited per client and per
// address, so nobody can flood someone's inbox from one place.
export async function POST(request) {
  if (!emailEnabled(request)) return fail(404, "Password reset is not available right now");
  if (!sameOrigin(request)) return crossOrigin();
  const body = await readJson(request);
  if (!body) return fail(400, "Send the form as JSON");
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) return fail(400, "Enter a valid email address", { email: "Enter a valid email address" });
  if (limited(`forgot:ip:${clientIp(request.headers)}`, 10, HOUR) || limited(`forgot:email:${email}`, 3, HOUR)) return tooMany();
  const origin = linkOrigin(request);
  after(() => sendPasswordReset(origin, email).catch((err) => console.error("password reset email failed:", err)));
  return ok({ sent: true });
}
