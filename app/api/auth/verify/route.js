import { LINK_EXPIRED, clientIp, crossOrigin, fail, limited, ok, readJson, sameOrigin, tooMany, verifyEmail } from "../../../../lib/auth";

export const dynamic = "force-dynamic";

// Public: confirms an email address with the token from a verify email. It does
// not sign anyone in, so the link works from any browser.
export async function POST(request) {
  if (!sameOrigin(request)) return crossOrigin();
  if (limited(`verify:${clientIp(request.headers)}`, 20, 15 * 60 * 1000)) return tooMany();
  const body = await readJson(request);
  if (!body) return fail(400, "Send the request as JSON");
  try {
    if (!(await verifyEmail(body.token))) return fail(400, LINK_EXPIRED);
    return ok({ verified: true });
  } catch (err) {
    console.error(err);
    return fail(500, "Could not confirm the email. Try again later.");
  }
}
