import { cache } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { colorLabel, industryPath, pagePatternPath, sectionPath, sitePageData, sitePath, styleLabel } from "../../../lib/site-pages";
import Shell, { breadcrumbLd, Card, JsonLd, SITE } from "../../_seo/Shell";

// /sites/<domain>: one public site as a crawlable HTML page (its labels, every
// captured page with its sections top to bottom, similar sites), the HTML twin
// of /designs/<domain>.md. Rendered on first request and cached (ISR): a crawl
// reads the cache, not the database. A removal request revalidates it at once
// (app/api/removal); other moves out of public view show within `revalidate`.
export const revalidate = 600;
export const dynamicParams = true;
// None at build time, so `next build` needs no database.
export const generateStaticParams = async () => [];

// Next has already decoded the segment.
const load = cache(async (ref) => sitePageData(ref));

const describe = (s) => {
  const bits = [s.industry && `${s.industry} website`, s.style.length && `${s.style.map(styleLabel).join(" and ").toLowerCase()} style`, s.theme && `${s.theme} theme`].filter(Boolean);
  const n = s.pages.length;
  const patterns = [...new Set(s.pages.map((p) => p.pattern).filter(Boolean))];
  return `Design of ${s.domain}${bits.length ? `: ${bits.join(", ")}` : ""}. ${n} captured page${n === 1 ? "" : "s"}${patterns.length ? ` (${patterns.slice(0, 6).join(", ")})` : ""} with every section top to bottom, palette and design score, on Sqrap.`;
};

export async function generateMetadata({ params }) {
  const s = await load((await params).domain);
  if (!s) return { title: "Not found — Sqrap", robots: { index: false } };
  const path = sitePath(s.canonical);
  const title = `${s.name} (${s.domain}) website design — Sqrap`;
  const description = describe(s);
  const og = s.pages[0]?.screens[0]?.sm;
  return {
    title, description,
    alternates: { canonical: path, types: { "text/markdown": `/designs/${s.domain}.md` } },
    openGraph: { title, description, type: "article", url: path, siteName: "Sqrap", ...(og ? { images: [{ url: og, alt: `Home page of ${s.domain}` }] } : {}) },
    twitter: { card: "summary_large_image", title, description },
    // A public site with no captured page yet is too thin to index.
    ...(s.pages.length ? {} : { robots: { index: false } }),
  };
}

export default async function SitePage({ params }) {
  const ref = (await params).domain;
  const s = await load(ref);
  if (!s) notFound();
  if (ref !== s.canonical) permanentRedirect(sitePath(s.canonical));

  const path = sitePath(s.domain);
  const crumbs = [{ name: "Sqrap", path: "/" }, { name: "Sites", path: "/sites" }, { name: s.name, path }];
  const ld = {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: `${s.name} website design`,
    url: `${SITE}${path}`,
    description: describe(s),
    isBasedOn: s.sourceUrl,
    about: { "@type": "WebSite", name: s.name, url: s.sourceUrl },
    ...(s.industry ? { genre: s.industry } : {}),
    ...(s.style.length ? { keywords: s.style.map(styleLabel).join(", ") } : {}),
    ...(s.capturedAt ? { dateCreated: s.capturedAt } : {}),
    ...(s.pages[0]?.screens[0]?.sm ? { thumbnailUrl: `${SITE}${s.pages[0].screens[0].sm}` } : {}),
    hasPart: s.pages.map((p) => ({ "@type": "CreativeWork", name: `${p.pattern || "Page"} — ${p.path}`, isBasedOn: p.sourceUrl })),
  };

  return (
    <Shell crumbs={crumbs}>
      <JsonLd data={[ld, breadcrumbLd(crumbs)]} />
      <header className="site-head">
        <h1>{s.name}</h1>
        <p className="site-source">
          Captured from <a href={s.sourceUrl} rel="noopener">{s.domain}</a>
        </p>
        {s.tagline && <p className="tagline">{s.tagline}</p>}
        <ul className="site-facts">
          {s.industry && <li>{industryPath(s.industry) ? <a className="chip chip-outline" href={industryPath(s.industry)}>{s.industry}</a> : <span className="chip">{s.industry}</span>}</li>}
          {s.style.map((st) => <li key={st}><span className="chip">{styleLabel(st)}</span></li>)}
          {s.theme && <li><span className="chip">{s.theme === "dark" ? "Dark" : "Light"} theme</span></li>}
          {s.color && <li><span className="chip">{colorLabel(s.color)}</span></li>}
          {s.score != null && <li><span className="chip">Design score {s.score}/10</span></li>}
        </ul>
        {s.palette.length > 0 && (
          <p className="palette"><span className="sr-only">Palette: </span>
            {s.palette.map((c) => <span key={c} className="palette-c"><span className="swatch" style={{ background: c }} aria-hidden="true" />{c}</span>)}
          </p>
        )}
        <p className="site-links">
          <a className="btn-primary" href={`/#/app/${encodeURIComponent(s.id)}`}>Open in the library</a>
          <a className="chip chip-outline" href={`/designs/${s.domain}.md`} type="text/markdown">Markdown for agents</a>
        </p>
      </header>

      <section className="seo-about" aria-labelledby="about-title">
        <h2 id="about-title" className="group-title">About this design</h2>
        <p>
          {s.name} ({s.domain}) is a real website captured by Sqrap{s.industry ? <>, filed under <b>{s.industry}</b></> : null}.{" "}
          {s.description ? `${s.description} ` : ""}
          Sqrap captured {s.pages.length} page{s.pages.length === 1 ? "" : "s"} of it, each split into its sections from top to bottom.
          {s.score != null ? ` Sqrap's design judge scored its home page ${s.score} out of 10.` : ""}
        </p>
        {s.reasons.length > 0 && <ul>{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
        <p className="attribution-note">The design, name and logo belong to <a href={s.sourceUrl} rel="noopener">{s.domain}</a>. Screenshots are shown for reference and link back to the source.</p>
      </section>

      {s.pages.map((p) => {
        const label = p.pattern || "Page";
        return (
          <section key={p.id} className="seo-page" aria-labelledby={`p-${p.id}`}>
            <h2 id={`p-${p.id}`} className="group-title">
              {pagePatternPath(p.pattern) ? <a href={pagePatternPath(p.pattern)}>{label}</a> : label} <span className="path">{p.path}</span>
            </h2>
            <p className="seo-page-sub">
              {p.title ? <>{p.title} · </> : null}
              {p.theme ? `${p.theme === "dark" ? "Dark" : "Light"} theme · ` : ""}
              <a href={p.sourceUrl} rel="noopener">View on {s.domain}</a>
            </p>
            <div className="seo-shots">
              {p.screens.map((sc) => (
                <figure key={sc.id} className={sc.platform === "mobile" ? "is-mobile" : ""}>
                  <span className={`frame${sc.platform === "mobile" ? " is-mobile" : ""}`}>
                    <img src={sc.sm} alt={`${label} page of ${s.domain} on ${sc.platform}${sc.theme ? `, ${sc.theme} theme` : ""}`} loading="lazy" decoding="async" />
                  </span>
                  <figcaption>{sc.platform === "mobile" ? "Mobile" : "Desktop"}</figcaption>
                </figure>
              ))}
            </div>
            {p.sections.length > 0 && (
              <>
                <h3 className="seo-h3">Sections, top to bottom</h3>
                <ol className="seo-sections">
                  {p.sections.map((x) => (
                    <li key={x.id}>
                      <span className="frame is-section">
                        {x.sm && <img src={x.sm} alt={`${x.type} section on ${s.domain}${p.theme ? `, ${p.theme} theme` : ""}`} loading="lazy" decoding="async" />}
                      </span>
                      {sectionPath(x.type) ? <a href={sectionPath(x.type)}>{x.type}</a> : <span>{x.type}</span>}
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        );
      })}

      {s.similar.length > 0 && (
        <section aria-labelledby="similar-title">
          <h2 id="similar-title" className="group-title">Similar sites</h2>
          <div className="app-grid">
            {s.similar.map((o) => (
              <Card key={o.id} href={sitePath(o.domain)} img={o.cover?.sm} mobile={o.cover?.platform === "mobile"}
                alt={`${o.cover?.pattern || "Home"} page of ${o.domain}${o.cover?.theme ? `, ${o.cover.theme} theme` : ""}`}
                name={o.name} sub={o.industry || o.domain} />
            ))}
          </div>
        </section>
      )}
    </Shell>
  );
}
