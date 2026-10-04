// Link-preview images (WhatsApp, X, Facebook) for app/**/opengraph-image.tsx. Server-only.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const ogSize = { width: 1200, height: 630 };

// Satori can't read woff2, so the images use its built-in sans font rather than Clash Display.
const logo = readFile(path.join(process.cwd(), "public/brand/mssn-logo-white.png")).then(
  (buf) => `data:image/png;base64,${buf.toString("base64")}`,
);

/** Deep-green card with the logo. With a title it becomes a page card; without one, the site card. */
export async function renderOgImage({ eyebrow, title }: { eyebrow?: string; title?: string } = {}) {
  const src = await logo;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "linear-gradient(135deg, #0d5239 0%, #0a3f2c 100%)",
          color: "white",
        }}
      >
        {/* 1200x359 source, scaled to keep its aspect ratio */}
        <img src={src} alt="" width={title ? 401 : 802} height={title ? 120 : 240} />

        {title ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {eyebrow && (
              <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: 3, textTransform: "uppercase", color: "#c1dc01" }}>
                {eyebrow}
              </div>
            )}
            <div style={{ fontSize: title.length > 60 ? 56 : 68, fontWeight: 700, lineHeight: 1.1 }}>{title}</div>
          </div>
        ) : (
          <div style={{ fontSize: 36, color: "rgba(255,255,255,0.85)", maxWidth: 900 }}>
            Muslim Students&apos; Society of Nigeria, LAUTECH Branch, Ogbomoso
          </div>
        )}

        <div style={{ display: "flex", fontSize: 26, color: "#c1dc01" }}>mssnlautech.org</div>
      </div>
    ),
    ogSize,
  );
}
