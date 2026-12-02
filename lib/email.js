// Transactional email (password reset, email verification) through Resend's
// REST API, with plain fetch. Server only: import it from route handlers or
// lib/auth.js, never from app/Sqrap.jsx or lib/sqrap.js.
//
// Configuration (README "Accounts"):
// - RESEND_API_KEY: from the Resend integration in the Vercel Marketplace.
// - SQRAP_EMAIL_FROM: the sender, on a domain verified in Resend
//   (default "Sqrap <no-reply@sqrap.com>").
// - Links point at SQRAP_PUBLIC_URL, else Vercel's production domain. Outside
//   production the request's own origin is used too. Never the Host header in
//   production: a forged Host would send the token to someone else's site.
//
// Without a key, outside production the message (link included) is printed to
// the server console so the flows can be tried locally. In production without a
// key (or without a trusted origin) email is off: auth/me reports
// emailEnabled: false and the client hides the flows.

const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "Sqrap <no-reply@sqrap.com>";

const isProduction = () => process.env.NODE_ENV === "production";
const resendKey = () => process.env.RESEND_API_KEY || "";

// The origin email links point at, or null when none can be trusted.
export function linkOrigin(request) {
  const configured = process.env.SQRAP_PUBLIC_URL?.replace(/\/$/, "");
  if (configured) return configured;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  return !isProduction() && request ? new URL(request.url).origin : null;
}

// Whether reset and verification emails can go out at all.
export const emailEnabled = (request) => Boolean(linkOrigin(request)) && (Boolean(resendKey()) || !isProduction());

// Sends one plain-text email. Throws on failure; callers log it, never show it.
export async function sendEmail({ to, subject, text }) {
  if (!resendKey()) {
    if (isProduction()) throw new Error("RESEND_API_KEY is not set");
    console.log(`\n[email, not sent: RESEND_API_KEY is unset]\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return;
  }
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${resendKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.SQRAP_EMAIL_FROM || DEFAULT_FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
}
