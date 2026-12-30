import { GOOGLE_COOKIE, clientIp, cookieHeader, fail, googleAuthUrl, googleEnabled, limited, pkce, returnTarget, tooMany } from "../../../../../lib/auth";

export const dynamic = "force-dynamic";

// Redirects to Google's consent screen. State, the PKCE verifier and where to
// return (?next=, allowlisted by returnTarget) ride in a short-lived httpOnly
// cookie that the callback checks.
export async function GET(request) {
  if (!googleEnabled()) return fail(404, "Google sign-in is not set up");
  if (limited(`google:${clientIp(request.headers)}`, 30, 15 * 60 * 1000)) return tooMany();
  const { verifier, challenge, state } = pkce();
  const next = returnTarget(new URL(request.url).searchParams.get("next"));
  return new Response(null, {
    status: 302,
    headers: {
      Location: googleAuthUrl(request, { state, challenge }),
      "Set-Cookie": cookieHeader(request, GOOGLE_COOKIE, `${state}.${verifier}.${next || ""}`, { maxAge: 600, path: "/api/auth/google" }),
      "Cache-Control": "no-store",
    },
  });
}
