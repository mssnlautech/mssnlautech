import { ogSize, renderOgImage } from "@/lib/og";

export const alt = "Event rentals from MSSN LAUTECH: tents, chairs, decoration and cooking materials";
export const size = ogSize;
export const contentType = "image/png";

export default function Image() {
  return renderOgImage({
    eyebrow: "Event rentals · Request a quote on WhatsApp",
    title: "Tents, chairs, decoration and cooking materials",
  });
}
