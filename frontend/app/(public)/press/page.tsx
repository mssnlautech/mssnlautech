import type { Metadata } from "next";
import { FilterChips } from "@/components/site/filter-chips";
import { PageHero } from "@/components/site/page-hero";
import { PostCard } from "@/components/site/post-card";
import { getPosts, isPressCategory, pressCategories, type PressCategory } from "@/lib/content/press";

export const metadata: Metadata = {
  title: "MSSN Press",
  description: "Campus news, Friday Khutbah summaries and world affairs from MSSN LAUTECH.",
  alternates: { canonical: "/press" },
};

export default async function PressPage({ searchParams }: PageProps<"/press">) {
  const { category } = await searchParams;
  const active = isPressCategory(category) ? category : undefined;
  const posts = await getPosts(active);

  const options = [
    { href: "/press", label: "All" },
    ...(Object.keys(pressCategories) as PressCategory[]).map((key) => ({
      href: `/press?category=${key}`,
      label: pressCategories[key].label,
    })),
  ];

  return (
    <>
      <PageHero
        eyebrow="MSSN Press"
        title={active ? pressCategories[active].label : "News & publications"}
        description={active ? pressCategories[active].description : "Campus news, Islamic knowledge and world affairs from the Editorial Board."}
      />
      <div className="mx-auto max-w-6xl px-4 py-12">
        <FilterChips label="Press categories" options={options} activeHref={active ? `/press?category=${active}` : "/press"} />
        {posts.length > 0 ? (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => (
              <PostCard key={post.slug} post={post} />
            ))}
          </div>
        ) : (
          <p className="mt-8 rounded-xl border border-dashed p-8 text-center text-muted-foreground">
            No articles in this category yet.
          </p>
        )}
      </div>
    </>
  );
}
