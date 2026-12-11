import { sitemapSites } from "../lib/agent-catalog";

// /sitemap.xml: the public pages and one /designs/<domain>.md per public site
// (sitemapSites: public status, no blocking opt-out), so crawlers and AI search
// find the catalog. Rebuilt at most hourly; built at deploy time, and without
// DATABASE_URL (a local build) it lists only the fixed pages.
export const revalidate = 3600;

const SITE = (process.env.SQRAP_PUBLIC_URL || "https://sqrap.com").replace(/\/$/, "");
// One sitemap holds at most 50,000 URLs. Past that, split it with
// generateSitemaps (node_modules/next/dist/docs, sitemap.md).
const MAX_URLS = 50000;

const PAGES = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/agents", changeFrequency: "weekly", priority: 0.9 },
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
  const sites = await sitemapSites();
  if (fixed.length + sites.length > MAX_URLS) console.warn(`sitemap: ${sites.length} public sites, over the ${MAX_URLS} URL limit; split it with generateSitemaps`);
  return [
    ...fixed,
    ...sites.slice(0, MAX_URLS - fixed.length).map((s) => ({
      url: `${SITE}/designs/${encodeURIComponent(s.domain)}.md`,
      lastModified: date(s.captured_at),
      changeFrequency: "weekly",
      priority: 0.6,
    })),
  ];
}
