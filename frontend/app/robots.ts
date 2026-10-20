import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    // The auth pages stay crawlable so search engines can see their noindex tag.
    rules: { userAgent: "*", allow: "/", disallow: "/portal" },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
