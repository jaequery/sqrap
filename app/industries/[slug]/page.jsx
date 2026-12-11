import { cache } from "react";
import { notFound } from "next/navigation";
import { industryExamples, industryPage, styleLabel } from "../../../lib/site-pages";
import Topic from "../../_seo/Topic";

// /industries/<slug>: the best public sites in one industry (lib/taxonomy.js
// INDUSTRIES), cached like /sites/<domain>.
export const revalidate = 3600;
export const dynamicParams = true;
export const generateStaticParams = async () => [];

const load = cache(async (slug) => {
  const topic = industryPage(slug);
  return topic ? { topic, data: await industryExamples(topic.value) } : null;
});

const intro = (t, n) => `Real ${t.value} websites captured page by page on Sqrap, ${n ? `${n} site${n === 1 ? "" : "s"} ` : ""}with their palettes, light or dark themes, visual styles and every section from hero to footer. Open one to see its pages, sections and design score.`;

export async function generateMetadata({ params }) {
  const r = await load((await params).slug);
  if (!r) return { title: "Not found — Sqrap", robots: { index: false } };
  const { topic, data } = r;
  const og = data.items.find((i) => i.cover?.sm)?.cover.sm;
  return {
    title: `${topic.title}: ${data.total} real examples — Sqrap`,
    description: intro(topic, data.total),
    alternates: { canonical: topic.path, types: { "text/markdown": `/designs.md?industry=${encodeURIComponent(topic.value)}` } },
    openGraph: { title: topic.title, description: intro(topic, data.total), url: topic.path, siteName: "Sqrap", type: "website", ...(og ? { images: [og] } : {}) },
    ...(data.total ? {} : { robots: { index: false } }),
  };
}

export default async function IndustryPage({ params }) {
  const r = await load((await params).slug);
  if (!r) notFound();
  const { topic, data } = r;
  return (
    <Topic topic={topic} data={data} intro={intro(topic, data.total)}
      parent={{ name: "Industries", path: "/sites#industries" }}
      alt={(it) => `Home page of ${it.domain}, a ${topic.value} website${it.cover?.theme ? `, ${it.cover.theme} theme` : ""}`}
      sub={(it) => it.style.map(styleLabel).join(", ") || it.domain} />
  );
}
