// The frame of the crawlable HTML pages (/sites, /sites/<domain>,
// /industries/<slug>, /patterns/<slug>): the top bar, breadcrumbs, the page and
// a footer of links, all server-rendered so a crawler or agent reads it without
// JavaScript. The interactive library stays at /#/apps.
import { FREE_CLAIM, FREE_DETAIL, REPO_URL } from "../../lib/claim";
import Mark from "../Mark";

// Absolute URLs for JSON-LD, as in app/sitemap.js.
export const SITE = (process.env.SQRAP_PUBLIC_URL || "https://sqrap.com").replace(/\/$/, "");

// <script type="application/ld+json"> with `<` escaped so text from a captured
// site cannot close the tag.
export function JsonLd({ data }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

// schema.org BreadcrumbList for `crumbs` ([{ name, path }]).
export const breadcrumbLd = (crumbs) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: `${SITE}${c.path}` })),
});

export default function Shell({ crumbs, children }) {
  return (
    <>
      <header className="topbar">
        <a className="brand" href="/#/apps" aria-label="Sqrap home">
          <Mark />
          <span className="wordmark" aria-hidden="true">Sqrap</span>
        </a>
        <nav className="topbar-end" aria-label="Sqrap">
          <a className="top-link" href="/sites">All sites</a>
          <a className="top-link" href="/agents">For agents</a>
        </nav>
      </header>
      <main className="main">
        {crumbs?.length > 1 && (
          <nav className="crumbs" aria-label="Breadcrumb">
            <ol>
              {crumbs.map((c, i) => (
                <li key={c.path}>{i < crumbs.length - 1 ? <a href={c.path}>{c.name}</a> : <span aria-current="page">{c.name}</span>}</li>
              ))}
            </ol>
          </nav>
        )}
        {children}
      </main>
      <footer className="seo-foot">
        <p><b>{FREE_CLAIM}</b> {FREE_DETAIL} <a href={REPO_URL} rel="noopener">GitHub</a></p>
        <p>
          <a href="/#/apps">Browse the library</a> · <a href="/sites">All sites</a> · <a href="/sites#industries">Industries</a> · <a href="/sites#patterns">Patterns</a> · <a href="/designs.md">Catalog for agents</a> · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a>
        </p>
        <p>Every design belongs to the site it was captured from; names and logos are their owners'.</p>
      </footer>
    </>
  );
}

// A grid card: a thumbnail linking to `href`, the name, and a caption line.
// `img` is an `sm` shot URL or null; `alt` describes it.
export function Card({ href, img, alt, name, sub, mobile = false, section = false }) {
  return (
    <a className="card" href={href}>
      <span className={`frame${mobile ? " is-mobile" : ""}${section ? " is-section" : ""}${img ? "" : " skel"}`}>
        {img && <img src={img} alt={alt} loading="lazy" decoding="async" />}
      </span>
      <span className="cap"><b>{name}</b>{sub ? ` ${sub}` : ""}</span>
    </a>
  );
}
