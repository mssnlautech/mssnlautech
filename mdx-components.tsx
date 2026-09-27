import type { MDXComponents } from "mdx/types";
import Link from "next/link";

// Required by @next/mdx in the App Router. Maps markdown elements to project components.
const components: MDXComponents = {
  a: ({ href = "", ...props }) =>
    href.startsWith("/") ? (
      <Link href={href} {...props} />
    ) : (
      <a href={href} target="_blank" rel="noopener noreferrer" {...props} />
    ),
};

export function useMDXComponents(): MDXComponents {
  return components;
}
