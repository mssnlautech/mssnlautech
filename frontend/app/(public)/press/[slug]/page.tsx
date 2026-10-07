import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd, organization } from "@/components/site/json-ld";
import { PageHero } from "@/components/site/page-hero";
import { PostCard } from "@/components/site/post-card";
import { Section } from "@/components/site/section";
import { getPost, getPostSlugs, getPosts, pressCategories } from "@/lib/content/press";
import { formatDate } from "@/lib/format";
import { siteName, siteUrl } from "@/lib/site";

export async function generateStaticParams() {
  return (await getPostSlugs()).map((slug) => ({ slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: PageProps<"/press/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const result = await getPost(slug);
  if (!result) return {};
  const { post } = result;
  return {
    title: post.title,
    description: post.excerpt,
    alternates: { canonical: `/press/${slug}` },
    // Replaces the root openGraph, so siteName is repeated; the image comes from ./opengraph-image.tsx.
    openGraph: {
      type: "article",
      siteName,
      locale: "en_NG",
      publishedTime: post.date,
      authors: [post.author],
      section: pressCategories[post.category].label,
    },
  };
}

export default async function PressArticlePage({ params }: PageProps<"/press/[slug]">) {
  const { slug } = await params;
  const result = await getPost(slug);
  if (!result) notFound();
  const { post, Content } = result;

  const related = (await getPosts(post.category)).filter((p) => p.slug !== post.slug).slice(0, 3);

  const url = `${siteUrl}/press/${post.slug}`;
  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: post.title,
    description: post.excerpt,
    datePublished: post.date,
    author: { "@type": "Person", name: post.author },
    publisher: organization,
    image: post.image ? new URL(post.image.src, siteUrl).href : `${url}/opengraph-image`,
    mainEntityOfPage: url,
  };

  return (
    <>
      <JsonLd data={articleJsonLd} />
      <PageHero
        eyebrow={pressCategories[post.category].label}
        title={post.title}
        back={{ href: "/press", label: "MSSN Press" }}
      >
        <p className="mt-5 text-sm text-white/75">
          {post.author} · <time dateTime={post.date}>{formatDate(post.date)}</time>
        </p>
      </PageHero>

      <article className="prose prose-lg mx-auto max-w-3xl px-4 py-14 prose-headings:font-heading prose-headings:font-semibold prose-headings:text-primary prose-a:text-primary prose-li:marker:text-brand-green">
        <p className="lead">{post.excerpt}</p>
        <Content />
      </article>

      {related.length > 0 && (
        <div className="bg-brand-tint">
          <Section title="More from this section">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((p) => (
                <PostCard key={p.slug} post={p} />
              ))}
            </div>
          </Section>
        </div>
      )}
    </>
  );
}
