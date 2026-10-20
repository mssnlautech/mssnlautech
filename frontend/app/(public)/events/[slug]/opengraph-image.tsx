import { eventCategories, eventPages, getEvent } from "@/lib/content/events";
import { formatEventWhen } from "@/lib/format";
import { ogSize, renderOgImage } from "@/lib/og";

export const alt = "MSSN LAUTECH event";
export const size = ogSize;
export const contentType = "image/png";

export function generateStaticParams() {
  return eventPages.map((e) => ({ slug: e.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = getEvent(slug);
  if (!event) return renderOgImage();
  return renderOgImage({
    eyebrow: `${eventCategories[event.category]} · ${formatEventWhen(event.startsAt, event.endsAt)}`,
    title: event.title,
  });
}
