import { cache } from "react";
import { notFound } from "next/navigation";
import { pagePatternExamples, patternPage, sectionExamples } from "../../../lib/site-pages";
import Topic from "../../_seo/Topic";

// /patterns/<slug>: the best public examples of one page pattern ("pricing-page")
// or section type ("hero-section") from lib/taxonomy.js, cached like /sites/<domain>.
export const revalidate = 3600;
export const dynamicParams = true;
export const generateStaticParams = async () => [];

const load = cache(async (slug) => {
  const topic = patternPage(slug);
  if (!topic) return null;
  return { topic, data: await (topic.kind === "page" ? pagePatternExamples(topic.value) : sectionExamples(topic.value)) };
});

const intro = (t, n) => (t.kind === "page"
  ? `${t.value} pages from real websites, captured by Sqrap${n ? ` on ${n} site${n === 1 ? "" : "s"}` : ""}. Each links to its site, with the page's sections top to bottom, palette, theme and design score.`
  : `${t.value} sections cropped from real websites by Sqrap${n ? `, from ${n} site${n === 1 ? "" : "s"}` : ""}. Each links to its site, where you see the section in place on its page with the rest of the design.`);

export async function generateMetadata({ params }) {
  const r = await load((await params).slug);
  if (!r) return { title: "Not found — Sqrap", robots: { index: false } };
  const { topic, data } = r;
  const og = data.items.find((i) => i.cover?.sm)?.cover.sm;
  const md = topic.kind === "page" ? { types: { "text/markdown": `/designs.md?pattern=${encodeURIComponent(topic.value)}` } } : {};
  return {
    title: `${topic.title}: ${data.total} real websites — Sqrap`,
    description: intro(topic, data.total),
    alternates: { canonical: topic.path, ...md },
    openGraph: { title: topic.title, description: intro(topic, data.total), url: topic.path, siteName: "Sqrap", type: "website", ...(og ? { images: [og] } : {}) },
    ...(data.total ? {} : { robots: { index: false } }),
  };
}

export default async function PatternPage({ params }) {
  const r = await load((await params).slug);
  if (!r) notFound();
  const { topic, data } = r;
  const theme = (it) => (it.cover?.theme ? `, ${it.cover.theme} theme` : "");
  return (
    <Topic topic={topic} data={data} intro={intro(topic, data.total)}
      parent={{ name: "Patterns", path: "/sites#patterns" }}
      alt={(it) => (topic.kind === "page"
        ? `${topic.value} page of ${it.domain} on ${it.cover?.platform || "desktop"}${theme(it)}`
        : `${topic.value} section on ${it.domain}${theme(it)}`)}
      sub={(it) => (topic.kind === "page" && it.path !== "/" ? it.path : it.industry || it.domain)} />
  );
}
