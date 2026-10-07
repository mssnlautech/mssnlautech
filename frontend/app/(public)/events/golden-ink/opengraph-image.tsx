import { goldenInk } from "@/lib/content/golden-ink";
import { ogSize, renderOgImage } from "@/lib/og";

export const alt = `${goldenInk.name}, MSSN LAUTECH`;
export const size = ogSize;
export const contentType = "image/png";

export default function Image() {
  // No prize amounts: the image font has no ₦ glyph, and fetching one fails at build time.
  return renderOgImage({
    eyebrow: `Essay competition · Deadline ${goldenInk.deadlineLabel}`,
    title: `${goldenInk.name}: ${goldenInk.tagline}`,
  });
}
