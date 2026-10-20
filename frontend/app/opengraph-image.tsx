import { ogSize, renderOgImage } from "@/lib/og";

export const alt = "MSSN LAUTECH — Muslim Students' Society of Nigeria, LAUTECH Branch";
export const size = ogSize;
export const contentType = "image/png";

export default function Image() {
  return renderOgImage();
}
