import type { MetadataRoute } from "next";
import { isStaging, siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  // The test site is never crawled; its pages also carry noindex.
  if (isStaging) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    // The auth pages stay crawlable so search engines can see their noindex tag.
    rules: { userAgent: "*", allow: "/", disallow: "/portal" },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
