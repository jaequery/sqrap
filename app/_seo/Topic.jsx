// An industry or pattern page (/industries/<slug>, /patterns/<slug>): a short
// intro and a grid of the best public examples, each linking to its site page.
import { sitePath } from "../../lib/site-pages";
import Shell, { breadcrumbLd, Card, JsonLd, SITE } from "./Shell";

// `topic`: an INDUSTRY_PAGES or PATTERN_PAGES entry; `data`: { total, items }
// from industryExamples, pagePatternExamples or sectionExamples; `intro`: text;
// `alt(item)`: the thumbnail's alt text; `sub(item)`: the caption after the name.
export default function Topic({ topic, data, intro, parent, alt, sub, related }) {
  const crumbs = [{ name: "Sqrap", path: "/" }, parent, { name: topic.title, path: topic.path }];
  const ld = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: topic.title,
    url: `${SITE}${topic.path}`,
    description: intro,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: data.items.length,
      itemListElement: data.items.map((it, i) => ({
        "@type": "ListItem", position: i + 1,
        item: { "@type": "CreativeWork", name: `${it.name} (${it.domain})`, url: `${SITE}${sitePath(it.domain)}`, isBasedOn: it.sourceUrl },
      })),
    },
  };
  return (
    <Shell crumbs={crumbs}>
      <JsonLd data={[ld, breadcrumbLd(crumbs)]} />
      <header className="site-head">
        <h1>{topic.title}</h1>
        <p className="tagline">{intro}</p>
      </header>
      {data.items.length ? (
        <>
          <p className="seo-count">
            {data.total > data.items.length ? `The ${data.items.length} best-scoring of ${data.total} sites` : `${data.total} site${data.total === 1 ? "" : "s"}`}, best design score first.
          </p>
          <div className="app-grid">
            {data.items.map((it) => (
              <Card key={it.id} href={sitePath(it.domain)} img={it.cover?.sm} alt={alt(it)}
                mobile={it.cover?.platform === "mobile" && !it.cover?.section} section={!!it.cover?.section}
                name={it.name} sub={sub(it)} />
            ))}
          </div>
        </>
      ) : (
        <div className="empty"><h2>No examples yet</h2><p>Nothing public carries this label yet. <a className="link" href="/sites">See all sites</a>.</p></div>
      )}
      {related}
    </Shell>
  );
}
