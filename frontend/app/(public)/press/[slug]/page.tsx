import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { JsonLd, organization } from "@/components/site/json-ld";
import { PageHero } from "@/components/site/page-hero";
import { PostGrid } from "@/components/site/post-grid";
import { Section } from "@/components/site/section";
import { getPost, getPostSlugs, getPosts, pressCategories } from "@/lib/content/press";
import { validateOriginalUrl } from "@/lib/content/press-checks.mjs";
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
    description: post.subtitle,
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
  const originalUrl = validateOriginalUrl(post.originalUrl);

  const url = `${siteUrl}/press/${post.slug}`;
  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: post.title,
    description: post.subtitle,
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
        description={post.subtitle}
        back={{ href: "/press", label: "MSSN Press" }}
      >
        <p className="mt-5 text-sm text-white/75">
          {post.author} · <time dateTime={post.date}>{formatDate(post.date)}</time>
        </p>
      </PageHero>

      {post.image && (
        <div className="mx-auto max-w-3xl px-4 pt-10 sm:pt-14">
          <div className="relative aspect-3/2 overflow-hidden rounded-2xl bg-brand-deep shadow-sm ring-1 ring-border">
            <Image src={post.image.src} alt={post.image.alt} fill preload sizes="(min-width: 768px) 720px, 100vw" className="object-cover" />
          </div>
        </div>
      )}

      {/* Footnote targets (#ref-n, #cite-n) land below the sticky header. */}
      <article className="prose prose-lg mx-auto max-w-3xl px-4 py-14 prose-headings:font-heading prose-headings:font-semibold prose-headings:text-primary prose-a:text-primary prose-li:marker:text-brand-green [&_[id]]:scroll-mt-24 [&_.references]:text-base [&_.references_li]:break-words">
        <Content />
        {originalUrl && (
          <p className="mt-12 border-t border-border pt-6 text-sm text-muted-foreground">
            <a href={originalUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-primary">
              Originally published on Substack
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </p>
        )}
      </article>

      {related.length > 0 && (
        <div className="bg-brand-tint">
          <Section title="More from this section">
            <PostGrid posts={related} />
          </Section>
        </div>
      )}
    </>
  );
}
