import type { NextConfig } from "next";
import createMDX from "@next/mdx";
import { circleOfEloquence } from "./lib/content/eloquence";

// MSSN Press posts that were removed. Their old addresses (and share images) go to the press
// list for good, so old links and search results don't end in a 404.
const removedPressSlugs = [
  "harmattan-semester-exam-timetable",
  "khutbah-summary-sincerity-in-seeking-knowledge",
  "welcome-fresh-students-orientation",
];

const nextConfig: NextConfig = {
  // The server deploy (.github/workflows/server-deploy.yml) builds with NEXT_OUTPUT=standalone: a
  // self-contained server in .next/standalone that runs without node_modules. Other builds
  // (local, CI, Netlify) are unchanged.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  async redirects() {
    const slugs = removedPressSlugs.join("|");
    return [
      { source: `/press/:slug(${slugs})`, destination: "/press", permanent: true },
      { source: `/press/:slug(${slugs})/:rest*`, destination: "/press", permanent: true },
      // Short links to the Editorial Board's programme, which is hosted elsewhere. Temporary
      // (307) so browsers don't cache them if the programme moves to another address.
      ...circleOfEloquence.paths.map((source) => ({ source, destination: circleOfEloquence.url, permanent: false })),
    ];
  },
};

// MSSN Press articles are .mdx files in content/press, imported by the press routes.
const withMDX = createMDX({
  options: {
    // Plugin names as strings so they work with Turbopack.
    remarkPlugins: ["remark-gfm"],
  },
});

export default withMDX(nextConfig);
