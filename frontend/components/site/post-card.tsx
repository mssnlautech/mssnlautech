import { News01Icon } from "@hugeicons/core-free-icons";
import { ContentCard } from "@/components/site/content-card";
import { pressCategories, type Post } from "@/lib/content/press";
import { formatDate } from "@/lib/format";

export function PostCard({ post }: { post: Post }) {
  return (
    <ContentCard
      media={post.image ? { kind: "image", ...post.image } : { kind: "placeholder", icon: News01Icon, tone: "lime" }}
      eyebrow={pressCategories[post.category].label}
      title={post.title}
      description={post.subtitle}
      href={`/press/${post.slug}`}
      meta={
        <>
          {post.author} · <time dateTime={post.date}>{formatDate(post.date)}</time>
        </>
      }
    />
  );
}
