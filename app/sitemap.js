import { sitemapSites } from "../lib/agent-catalog";
import { sitePath, topicCounts } from "../lib/site-pages";

// /sitemap.xml: the public pages, the industry and pattern pages that have
// public examples, and per public site (sitemapSites: public status, no blocking
// opt-out) its HTML page /sites/<domain> and markdown twin /designs/<domain>.md,
// so crawlers and AI search find the catalog. Rebuilt at most hourly; built at deploy time, and without
// DATABASE_URL (a local build) it lists only the fixed pages.
export const revalidate = 3600;

const SITE = (process.env.SQRAP_PUBLIC_URL || "https://sqrap.com").replace(/\/$/, "");
// One sitemap holds at most 50,000 URLs. Past that, split it with
// generateSitemaps (node_modules/next/dist/docs, sitemap.md).
const MAX_URLS = 50000;

const PAGES = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/agents", changeFrequency: "weekly", priority: 0.9 },
  { path: "/sites", changeFrequency: "daily", priority: 0.9 },
  { path: "/designs.md", changeFrequency: "daily", priority: 0.9 },
  { path: "/llms.txt", changeFrequency: "weekly", priority: 0.8 },
  { path: "/llms-full.txt", changeFrequency: "daily", priority: 0.8 },
  { path: "/terms", changeFrequency: "monthly", priority: 0.3 },
];

const date = (v) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : undefined;
};

export default async function sitemap() {
  const fixed = PAGES.map(({ path, ...rest }) => ({ url: `${SITE}${path}`, ...rest }));
  if (!process.env.DATABASE_URL) return fixed;
  const [sites, topics] = await Promise.all([sitemapSites(), topicCounts()]);
  const topicUrls = [...topics.industries, ...topics.patterns].filter((t) => t.count)
    .map((t) => ({ url: `${SITE}${t.path}`, changeFrequency: "weekly", priority: 0.7 }));
  const head = [...fixed, ...topicUrls];
  // Two URLs per site: its HTML page and its markdown twin.
  const room = Math.floor((MAX_URLS - head.length) / 2);
  if (sites.length > room) console.warn(`sitemap: ${sites.length} public sites, over the ${MAX_URLS} URL limit; split it with generateSitemaps`);
  return [
    ...head,
    // The HTML page only once the site has a captured page (it is noindex before).
    ...sites.slice(0, room).flatMap((s) => [
      s.pages && { url: `${SITE}${sitePath(s.domain)}`, lastModified: date(s.captured_at), changeFrequency: "weekly", priority: 0.7 },
      { url: `${SITE}/designs/${encodeURIComponent(s.domain)}.md`, lastModified: date(s.captured_at), changeFrequency: "weekly", priority: 0.6 },
    ].filter(Boolean)),
  ];
}
