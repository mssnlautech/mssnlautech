import type { NextConfig } from "next";
import createMDX from "@next/mdx";

// Same rule as features.comingSoon in lib/features.ts: on unless NEXT_PUBLIC_COMING_SOON is "false".
const comingSoon = process.env.NEXT_PUBLIC_COMING_SOON !== "false";

const nextConfig: NextConfig = {
  async rewrites() {
    return {
      // Until launch, "/" serves the coming-soon page while the address bar stays "/". It has to be
      // beforeFiles: the home page file exists, and plain rewrites only run when no file matches.
      beforeFiles: comingSoon ? [{ source: "/", destination: "/coming-soon" }] : [],
      afterFiles: [],
      fallback: [],
    };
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
