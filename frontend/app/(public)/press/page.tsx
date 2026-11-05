import type { Metadata } from "next";
import { EloquenceCta } from "@/components/site/eloquence-cta";
import { FilterChips } from "@/components/site/filter-chips";
import { PageHero } from "@/components/site/page-hero";
import { PostGrid } from "@/components/site/post-grid";
import { getPosts, isPressCategory, pressCategories, type PressCategory } from "@/lib/content/press";

export const metadata: Metadata = {
  title: "MSSN Press",
  description: "Campus news, Friday Khutbah summaries and world affairs from MSSN LAUTECH.",
  alternates: { canonical: "/press" },
};

export default async function PressPage({ searchParams }: PageProps<"/press">) {
  const { category } = await searchParams;
  const active = isPressCategory(category) ? category : undefined;
  const all = await getPosts();
  const posts = active ? all.filter((p) => p.category === active) : all;

  // Only categories that have posts get a chip, and with fewer than two there is nothing to filter.
  const used = (Object.keys(pressCategories) as PressCategory[]).filter((key) => all.some((p) => p.category === key));
  const options = [
    { href: "/press", label: "All" },
    ...used.map((key) => ({ href: `/press?category=${key}`, label: pressCategories[key].label })),
  ];

  return (
    <>
      <PageHero
        eyebrow="MSSN Press"
        title={active ? pressCategories[active].label : "News & publications"}
        description={active ? pressCategories[active].description : "Campus news, Islamic knowledge and world affairs from the Editorial Board."}
      />
      <div className="mx-auto max-w-6xl px-4 py-12">
        {used.length > 1 && (
          <FilterChips label="Press categories" options={options} activeHref={active ? `/press?category=${active}` : "/press"} />
        )}
        {posts.length > 0 ? (
          <PostGrid posts={posts} className={used.length > 1 ? "mt-8" : undefined} />
        ) : (
          <p className="mt-8 rounded-xl border border-dashed p-8 text-center text-muted-foreground">
            No articles in this category yet.
          </p>
        )}
        <EloquenceCta className="mt-16" />
      </div>
    </>
  );
}
