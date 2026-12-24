import { News01Icon } from "@hugeicons/core-free-icons";
import { ContentCard } from "@/components/site/content-card";
import { pressCategories, type Post } from "@/lib/content/press";
import { formatDate } from "@/lib/format";

export function PostCard({ post }: { post: Post }) {
  return (
    <ContentCard
      media={post.image ? { kind: "image", ...post.image } : { kind: "placeholder", icon: News01Icon, tone: "lime" }}
      // Press artwork is made at 3:2, so the card shows all of it (titles and logos included).
      mediaAspect="photo"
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
