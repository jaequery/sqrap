import { AGENT_CLAIM, CLAIM, CLAIM_DETAIL, REPO_URL, SITE_DESCRIPTION, SITE_TITLE } from "../lib/claim";
import Sqrap from "./Sqrap";
import Mark from "./Mark";

// Share previews for the home page only, so /privacy, /terms and /agents do not inherit them.
export const metadata = {
  openGraph: { title: SITE_TITLE, description: SITE_DESCRIPTION, siteName: "Sqrap", type: "website", url: "/" },
  twitter: { card: "summary", title: SITE_TITLE, description: SITE_DESCRIPTION },
};

// What an agent that reads this page's HTML learns about the site.
const JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Sqrap",
  url: "https://sqrap.com/",
  license: "https://opensource.org/licenses/MIT",
  codeRepository: REPO_URL,
  description: `${CLAIM} ${CLAIM_DETAIL} ${AGENT_CLAIM} A library of real, well-designed websites, labeled by industry, style, theme, palette, page and section. Agents connect through the MCP server at /mcp with an account's API key.`,
}).replace(/</g, "\\u003c");

export default function Page() {
  return (
    <>
      <header className="topbar" id="topbar">
        <a className="brand" href="#/apps" aria-label="Sqrap home">
          <Mark />
          <span className="wordmark" aria-hidden="true">Sqrap</span>
        </a>
        <div className="topbar-end">
          <div className="search-wrap">
            <button className="search-toggle" id="search-toggle" type="button" aria-label="Search" aria-controls="q" aria-expanded="false"></button>
            <label className="search">
              <span className="sr-only">Search sites, pages or sections</span>
              <span className="search-ic" id="search-icon" aria-hidden="true"></span>
              <input id="q" type="search" autoComplete="off" placeholder="Search — try “Pricing”"
                role="combobox" aria-autocomplete="list" aria-controls="suggest" aria-expanded="false" />
              <button className="clear-q" id="clear-q" type="button" aria-label="Clear search" hidden></button>
            </label>
            <div className="suggest" id="suggest" role="listbox" aria-label="Suggestions" hidden></div>
          </div>
          <button className="top-link" id="about-btn" type="button">About</button>
          <a className="top-link" id="liked-link" href="#/liked">Liked</a>
          <a className="top-link" id="boards-link" href="#/boards">Boards</a>
          <a className="connect-btn" id="connect-btn" href="#/connect">
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0V8ZM12 17v4" /></svg>
            Connect your agent
          </a>
          <div className="account" id="account"></div>
        </div>
      </header>

      <main className="main">
        {/* The Sqrap film: a poster until it is pressed, then lib/sqrap.js plays it in #lightbox and hides this outside the unfiltered home view. */}
        <button className="film-hero" id="film-hero" type="button" data-film aria-label="Watch the Sqrap film, 43 seconds">
          <img src="/film/sqrap-film-poster.jpg" width={1920} height={1080} alt="" fetchPriority="high"
            srcSet="/film/sqrap-film-poster-640.webp 640w, /film/sqrap-film-poster-960.webp 960w, /film/sqrap-film-poster-1440.webp 1440w, /film/sqrap-film-poster-1920.webp 1920w"
            sizes="(max-width: 640px) calc(100vw - 32px), (max-width: 1100px) calc(100vw - 48px), 960px" />
          <span className="film-play" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M8 5.2v13.6a.6.6 0 0 0 .92.5l10.6-6.8a.6.6 0 0 0 0-1L8.92 4.7A.6.6 0 0 0 8 5.2Z" /></svg>
          </span>
          <span className="film-time" aria-hidden="true">0:43</span>
        </button>
        {/* Server-rendered, so agents that fetch the page without running JS read it too. lib/sqrap.js hides it outside the browse views. */}
        <p className="agent-note" id="agent-note">
          <b>The open-source alternative to Mobbin.</b> {CLAIM_DETAIL}{" "}
          <a href={REPO_URL} rel="noopener">GitHub</a>
          <br />
          <b>The most AI agent friendly design inspiration site on the internet.</b>{" "}
          Give your agent a project brief, and it picks the design that fits.{" "}
          <a href="/agents">How it works</a> · <a href="/sites">All sites</a>
        </p>
        <div className="toolbar" id="toolbar"></div>
        <section className="view" id="view" aria-live="polite"></section>
      </main>

      {/* The "Add to board" menu (lib/sqrap.js toggleBoardMenu), placed under whichever board button opened it. */}
      <div className="menu board-menu" id="board-menu" role="menu" aria-label="Add to board" hidden></div>

      <div className="lightbox" id="lightbox" hidden role="dialog" aria-modal="true" aria-label="Screenshot viewer"></div>

      <dialog id="about">
        <h2>About Sqrap</h2>
        <p><b>{CLAIM}</b> {CLAIM_DETAIL} The code is MIT licensed <a className="link" href={REPO_URL} rel="noopener">on GitHub</a>.</p>
        <p>Sqrap is an open library of real, well-designed websites from around the world. Browse by site, by page or by section, search, and filter by platform, page pattern, section type, industry, color, light or dark theme, style and country.</p>
        <p>Every screenshot links to the site it was captured from, and each site's name and logo belong to its owner. Read how we handle account data in the <a className="link" href="/privacy">privacy policy</a>.</p>
        <p>Own a site listed here? <button className="link" id="removal-open" type="button">Request removal</button></p>
        <p>{AGENT_CLAIM} Every design is labeled so an agent can read it, compare it with your project and pick the best fit: <a className="link" href="#/connect" id="about-connect">connect your agent</a> with your account's API key, see <a className="link" href="/agents">how it works</a>, and read the <a className="link" href="/terms">terms for agents and API use</a>.</p>
        <form method="dialog"><button className="btn-primary">Got it</button></form>
      </dialog>

      <dialog id="removal" aria-labelledby="removal-title">
        <h2 id="removal-title">Request removal</h2>
        <p>Tell us which site is yours. It is hidden from Sqrap right away and never captured again.</p>
        <form id="removal-form" noValidate>
          <label className="field" data-field="domain">Your site's domain
            <input name="domain" type="text" inputMode="url" autoComplete="url" placeholder="example.com" required maxLength={300} />
            <small className="err" hidden></small>
          </label>
          <label className="field" data-field="email">Email
            <input name="email" type="email" autoComplete="email" placeholder="you@example.com" required maxLength={254} />
            <small className="err" hidden></small>
          </label>
          <label className="field" data-field="reason">Reason (optional)
            <textarea name="reason" rows={3} maxLength={1000}></textarea>
          </label>
          <p className="form-status" id="removal-status" role="status"></p>
          <div className="row">
            <button className="btn-primary" type="submit">Send request</button>
            <button className="chip" type="button" id="removal-close">Close</button>
          </div>
        </form>
      </dialog>

      <dialog id="auth" aria-labelledby="auth-title">
        <h2 id="auth-title">Sign in</h2>
        <p className="auth-lead" id="auth-lead" hidden></p>
        <a className="google-btn" id="auth-google" href="/api/auth/google/start" hidden>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
          </svg>
          Continue with Google
        </a>
        <div className="auth-or" id="auth-or" hidden>or</div>
        <form id="auth-form" noValidate>
          <label className="field" data-field="email">Email
            <input name="email" type="email" autoComplete="email" placeholder="you@example.com" required maxLength={254} />
            <small className="err" hidden></small>
          </label>
          {/* Not a wrapping <label>: "Forgot password?" must stay out of the field's name and clicks. It follows the input so Tab reaches the password first. */}
          <div className="field auth-password" data-field="password">
            <label htmlFor="auth-password" id="auth-password-label">Password</label>
            <input id="auth-password" name="password" type="password" autoComplete="current-password" required maxLength={200} aria-describedby="auth-password-err" />
            <a className="auth-forgot" id="auth-forgot" href="#/forgot" hidden>Forgot password?</a>
            <small className="err" id="auth-password-err" hidden></small>
          </div>
          <p className="form-status" id="auth-status" role="status"></p>
          <button className="btn-primary" type="submit" id="auth-submit">Sign in</button>
        </form>
        {/* After the form, so the dialog does not open with focus on it. */}
        <button className="dialog-close" type="button" id="auth-close" aria-label="Close">
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <p className="auth-foot" id="auth-switch-row"><span id="auth-switch-text"></span> <a className="link" id="auth-switch" href="#/signup">Sign up</a></p>
        <p className="auth-foot"><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
      </dialog>

      {/* #/connect: lib/sqrap.js fills in the prompt. The key in it is masked until Copy creates one. */}
      <dialog id="connect" aria-labelledby="connect-title">
        <button className="connect-close" type="button" id="connect-close" aria-label="Close">
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <div className="connect-link" aria-hidden="true">
          <span className="connect-tile is-sqrap"><Mark /></span>
          <span className="connect-wire"></span>
          <svg className="i" viewBox="0 0 24 24"><path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0V8ZM12 17v4" /></svg>
          <span className="connect-wire"></span>
          <span className="connect-tile"><svg className="i" viewBox="0 0 24 24"><path d="m5 7 5 5-5 5M12.5 17H19" /></svg></span>
        </div>
        <h2 id="connect-title">Connect your agent</h2>
        <p className="connect-lead">Copy one prompt and paste it into Claude Code, Cursor or any agent. It sets itself up.</p>
        <div className="connect-card" id="connect-card">
          <div className="connect-prompt" id="connect-prompt" tabIndex={0} role="group" aria-label="Prompt for your agent"></div>
        </div>
        <p className="form-status" id="connect-status" role="status"></p>
        <button className="btn-primary" type="button" id="connect-copy">Copy prompt</button>
        <p className="connect-note">
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>
          Holds your private key. <a className="link" href="#/keys">Manage keys</a>
        </p>
      </dialog>

      <dialog id="keys" aria-labelledby="keys-title">
        <h2 id="keys-title">API keys</h2>
        <p>Keys let your scripts and AI agents read Sqrap through the <a className="link" href="/api/v1/openapi.json" target="_blank" rel="noopener">API</a> and the MCP server. Send one as <code>Authorization: Bearer &lt;key&gt;</code>, see <a className="link" href="/agents">setup for Claude Code, Cursor and VS Code</a>, and follow the <a className="link" href="/terms">terms for agents</a>.</p>
        <div className="key-new" id="keys-new" hidden>
          <p>Copy your new key now. Sqrap keeps only a fingerprint of it, so it is not shown again.</p>
          <div className="key-reveal">
            <code id="keys-new-value"></code>
            <button className="chip" type="button" id="keys-copy">Copy</button>
          </div>
        </div>
        <ul className="key-list" id="keys-list" aria-label="Your keys"></ul>
        <form id="keys-form" noValidate>
          <label className="field" data-field="name">Name (optional)
            <input name="name" type="text" autoComplete="off" placeholder="e.g. Claude Code on my laptop" maxLength={60} />
          </label>
          <p className="form-status" id="keys-status" role="status"></p>
          <div className="row">
            <button className="btn-primary" type="submit" id="keys-create">Create key</button>
            <button className="chip" type="button" id="keys-close">Close</button>
          </div>
        </form>
      </dialog>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON_LD }} />
      <Sqrap />
    </>
  );
}
