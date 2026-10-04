import { getPost, getPostSlugs, pressCategories } from "@/lib/content/press";
import { ogSize, renderOgImage } from "@/lib/og";

export const alt = "MSSN Press article";
export const size = ogSize;
export const contentType = "image/png";

export async function generateStaticParams() {
  return (await getPostSlugs()).map((slug) => ({ slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await getPost(slug);
  if (!result) return renderOgImage();
  return renderOgImage({ eyebrow: `MSSN Press · ${pressCategories[result.post.category].label}`, title: result.post.title });
}
