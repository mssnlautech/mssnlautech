// MSSN Press articles (PRD §3.2). Each article is content/press/<slug>.mdx and
// exports a `metadata` object matching PostMeta. Server-only (reads the file system).
import fs from "node:fs/promises";
import path from "node:path";
import type { MDXContent } from "mdx/types";

export const pressCategories = {
  campus: {
    label: "Campus & LAUTECH",
    description: "Senate updates, academic calendars and exam schedules.",
  },
  islamic: {
    label: "Islamic Knowledge & Fiqh",
    description: "Weekly Friday Khutbah summaries and seasonal guides.",
  },
  world: {
    label: "World & Current Affairs",
    description: "Socio-economic analysis and global Muslim affairs.",
  },
} as const;

export type PressCategory = keyof typeof pressCategories;

export type PostMeta = {
  title: string;
  excerpt: string;
  category: PressCategory;
  date: string; // YYYY-MM-DD
  author: string;
  image?: { src: string; alt: string };
};

export type Post = PostMeta & { slug: string };

const PRESS_DIR = path.join(process.cwd(), "content", "press");

export function isPressCategory(value: unknown): value is PressCategory {
  return typeof value === "string" && value in pressCategories;
}

export async function getPostSlugs() {
  const files = await fs.readdir(PRESS_DIR);
  return files.filter((f) => f.endsWith(".mdx")).map((f) => f.slice(0, -".mdx".length));
}

async function load(slug: string) {
  return (await import(`@/content/press/${slug}.mdx`)) as { default: MDXContent; metadata: PostMeta };
}

/** Returns the article, or null if no file matches the slug. */
export async function getPost(slug: string) {
  // Only import slugs that exist on disk, so the URL can never pick an arbitrary module.
  if (!(await getPostSlugs()).includes(slug)) return null;
  const mod = await load(slug);
  return { post: { ...mod.metadata, slug } satisfies Post, Content: mod.default };
}

/** All articles, newest first, optionally filtered by category. */
export async function getPosts(category?: PressCategory): Promise<Post[]> {
  const slugs = await getPostSlugs();
  const posts = await Promise.all(slugs.map(async (slug) => ({ ...(await load(slug)).metadata, slug })));
  return posts
    .filter((p) => !category || p.category === category)
    .sort((a, b) => b.date.localeCompare(a.date));
}
