import { PostCard } from "@/components/site/post-card";
import type { Post } from "@/lib/content/press";
import { cn } from "@/lib/utils";

/**
 * Press cards laid out for however many there are: one post gets a single readable-width column
 * instead of a 3-column grid with two empty cells, two get two columns, three or more the full grid.
 */
export function PostGrid({ posts, className }: { posts: Post[]; className?: string }) {
  const layout = posts.length === 1 ? "max-w-xl" : posts.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <div className={cn("grid gap-5", layout, className)}>
      {posts.map((post) => (
        <PostCard key={post.slug} post={post} />
      ))}
    </div>
  );
}
