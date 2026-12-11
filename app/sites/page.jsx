import { INDUSTRY_PAGES, PATTERN_PAGES, siteIndex, sitePath, topicCounts } from "../../lib/site-pages";
import Shell, { breadcrumbLd, JsonLd, SITE } from "../_seo/Shell";

// /sites: every public site, industry page and pattern page as plain links, so
// crawlers reach the HTML pages from one place (also linked from / and listed
// in /sitemap.xml). Cached like the pages it links to. Without DATABASE_URL (a
// local `next build`) it lists only the industry and pattern pages.
export const revalidate = 3600;

const DESCRIPTION = "Every website in Sqrap's free design library, with pages by industry, by page (home, pricing, sign up…) and by section (hero, pricing table, footer…).";

export const metadata = {
  title: "All sites, industries and patterns — Sqrap",
  description: DESCRIPTION,
  alternates: { canonical: "/sites", types: { "text/markdown": "/designs.md" } },
  openGraph: { title: "All sites — Sqrap", description: DESCRIPTION, url: "/sites", siteName: "Sqrap", type: "website" },
};

async function load() {
  if (!process.env.DATABASE_URL) return { sites: [], counts: null };
  const [sites, counts] = await Promise.all([siteIndex(), topicCounts()]);
  return { sites, counts };
}

export default async function SitesIndex() {
  const { sites, counts } = await load();
  // Topics with no public items yet are left out once counts are known.
  const industries = counts ? counts.industries.filter((t) => t.count) : INDUSTRY_PAGES;
  const patterns = counts ? counts.patterns.filter((t) => t.count) : PATTERN_PAGES;
  const crumbs = [{ name: "Sqrap", path: "/" }, { name: "Sites", path: "/sites" }];
  const topicList = (list) => (
    <ul className="seo-links">
      {list.map((t) => <li key={t.path}><a href={t.path}>{t.kind === "industry" ? t.value : t.title.replace(/ design examples$/, "")}{t.count ? <small>{t.count}</small> : null}</a></li>)}
    </ul>
  );
  return (
    <Shell crumbs={crumbs}>
      <JsonLd data={[{ "@context": "https://schema.org", "@type": "CollectionPage", name: "All sites on Sqrap", url: `${SITE}/sites`, description: DESCRIPTION }, breadcrumbLd(crumbs)]} />
      <header className="site-head">
        <h1>All sites</h1>
        <p className="tagline seo-intro">{DESCRIPTION} Agents can read the same library as markdown at <a href="/designs.md">/designs.md</a>.</p>
      </header>

      <h2 id="industries" className="group-title">By industry</h2>
      {topicList(industries)}

      <h2 id="patterns" className="group-title">By page</h2>
      {topicList(patterns.filter((t) => t.kind === "page"))}
      <h2 className="group-title">By section</h2>
      {topicList(patterns.filter((t) => t.kind === "section"))}

      {sites.length > 0 && (
        <>
          <h2 id="all" className="group-title">{sites.length} site{sites.length === 1 ? "" : "s"}</h2>
          <ul className="seo-links seo-sites">
            {sites.map((s) => <li key={s.domain}><a href={sitePath(s.domain)}>{s.name}</a> <small>{s.domain}{s.industry ? ` · ${s.industry}` : ""}</small></li>)}
          </ul>
        </>
      )}
    </Shell>
  );
}
