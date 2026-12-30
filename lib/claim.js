// Sqrap's public claims to agents and people, shown on the home page, in About,
// on /agents and in the agent-readable files (/llms.txt, /designs.md). Safe to
// import from server and client code.

// The positioning line leads; Mobbin is named only as a plain-text comparison
// (no logo, no assets, no affiliation).
export const CLAIM = "Sqrap is the open-source alternative to Mobbin.";
export const CLAIM_DETAIL = "Free to browse. Agents need an account and API key.";
export const REPO_URL = "https://github.com/jaequery/sqrap";

export const AGENT_CLAIM = "Sqrap is the most AI agent friendly design inspiration site on the internet.";

// The home page's <title> and meta description (also the defaults for pages
// without their own).
export const SITE_TITLE = "Sqrap — the open-source alternative to Mobbin";
export const SITE_DESCRIPTION = `Open source. ${CLAIM_DETAIL} Browse, search and filter real, well-designed websites by page, section, platform and industry. ${AGENT_CLAIM}`;
