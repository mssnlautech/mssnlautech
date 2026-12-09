import type { MetadataRoute } from "next";
import { directorates } from "@/lib/content/directorates";
import { eventPages } from "@/lib/content/events";
import { getPosts } from "@/lib/content/press";
import { siteUrl } from "@/lib/site";

const staticPaths = ["", "/about", "/press", "/events", "/events/dawrah", "/events/golden-ink", "/rentals", "/directorate", "/executives", "/faq", "/privacy", "/terms"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await getPosts();

  return [
    ...staticPaths.map((path) => ({ url: `${siteUrl}${path}` })),
    ...posts.map((p) => ({ url: `${siteUrl}/press/${p.slug}`, lastModified: p.date })),
    ...eventPages.map((e) => ({ url: `${siteUrl}/events/${e.slug}` })),
    ...directorates.map((d) => ({ url: `${siteUrl}/directorate/${d.slug}` })),
  ];
}
