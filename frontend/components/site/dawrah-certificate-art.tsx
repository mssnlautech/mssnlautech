"use client";

import { useId } from "react";

/**
 * Background art for the landscape Dawrah certificate: a deep green side panel with flowing gold
 * ribbons, a gold frame, a corner sweep and a medallion. Drawn on an A4-landscape canvas
 * (1123 x 794), so it scales with the certificate.
 *
 * Gradient ids come from useId: the page holds two certificates (on screen and the print copy),
 * and a url(#id) that points into the hidden one would leave the other without its gold.
 */
export function DawrahCertificateArt({ arabicFont }: { arabicFont: string }) {
  const id = useId().replace(/:/g, "");
  const panel = `${id}-panel`;
  const gold = `${id}-gold`;
  const goldSoft = `${id}-gold-soft`;
  const arcTop = `${id}-arc-top`;
  const arcBottom = `${id}-arc-bottom`;

  return (
    <svg viewBox="0 0 1123 794" preserveAspectRatio="xMidYMid slice" aria-hidden className="absolute inset-0 h-full w-full">
      <defs>
        <linearGradient id={panel} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0b4430" />
          <stop offset="0.55" stopColor="#0d5239" />
          <stop offset="1" stopColor="#052217" />
        </linearGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#7a5a12" />
          <stop offset="0.22" stopColor="#e9c867" />
          <stop offset="0.38" stopColor="#fff2b8" />
          <stop offset="0.55" stopColor="#c99a2e" />
          <stop offset="0.75" stopColor="#8a6417" />
          <stop offset="0.9" stopColor="#f0d27a" />
          <stop offset="1" stopColor="#a87d22" />
        </linearGradient>
        <linearGradient id={goldSoft} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#c99a2e" />
          <stop offset="0.5" stopColor="#f3d98a" />
          <stop offset="1" stopColor="#b8892a" />
        </linearGradient>
        <path id={arcTop} d="M 61 655 A 56 56 0 0 1 173 655" />
        <path id={arcBottom} d="M 55 655 A 62 62 0 0 0 179 655" />
      </defs>

      {/* Paper */}
      <rect width="1123" height="794" fill="#fffdf8" />

      {/* Side panel with a flowing edge */}
      <path d="M0 0 H236 C200 120 266 236 218 352 C174 458 242 560 210 660 C196 712 218 760 230 794 H0 Z" fill={`url(#${panel})`} />

      {/* Gold ribbons */}
      <g fill="none" strokeLinecap="round">
        <path d="M150 -30 C330 150 60 310 236 476 S300 700 150 830" stroke={`url(#${gold})`} strokeWidth="64" opacity="0.14" />
        <path d="M120 -30 C300 140 40 300 220 470 S290 700 130 830" stroke={`url(#${gold})`} strokeWidth="26" opacity="0.95" />
        <path d="M170 -30 C330 160 80 320 250 480 S310 690 180 830" stroke={`url(#${gold})`} strokeWidth="11" opacity="0.9" />
        <path d="M60 -30 C230 120 -10 330 170 480 S230 720 80 830" stroke={`url(#${gold})`} strokeWidth="16" opacity="0.8" />
        <path d="M232 -30 C362 180 152 330 282 500 S300 720 230 830" stroke={`url(#${gold})`} strokeWidth="5" opacity="0.85" />
        <path d="M128 -30 C306 142 48 302 226 472 S296 700 136 830" stroke="#fff6cf" strokeWidth="1.6" opacity="0.75" />
        <path d="M66 -30 C236 122 -4 332 176 482 S236 720 86 830" stroke="#fff6cf" strokeWidth="1.2" opacity="0.6" />
        <path d="M30 -30 C170 100 -40 360 120 500 S200 740 40 830" stroke={`url(#${gold})`} strokeWidth="3" opacity="0.7" />
      </g>

      {/* Corner sweep, bottom right */}
      <g fill="none" strokeLinecap="round">
        <path d="M1150 650 C1085 700 1110 760 1040 830" stroke={`url(#${gold})`} strokeWidth="16" opacity="0.9" />
        <path d="M1150 690 C1105 730 1120 780 1075 830" stroke={`url(#${gold})`} strokeWidth="6" opacity="0.8" />
        <path d="M1150 620 C1070 680 1095 750 1010 830" stroke={`url(#${gold})`} strokeWidth="2.5" opacity="0.7" />
      </g>

      {/* Frame */}
      <rect x="14" y="14" width="1095" height="766" fill="none" stroke={`url(#${goldSoft})`} strokeWidth="2" />
      <rect x="22" y="22" width="1079" height="750" fill="none" stroke="#c99a2e" strokeWidth="0.75" opacity="0.6" />

      {/* Medallion */}
      <g>
        <circle cx="117" cy="655" r="78" fill="#062a1c" stroke={`url(#${goldSoft})`} strokeWidth="4" />
        <circle cx="117" cy="655" r="68" fill="none" stroke="#e9c867" strokeWidth="1" opacity="0.8" />
        <circle cx="117" cy="655" r="40" fill="none" stroke="#e9c867" strokeWidth="1" opacity="0.8" />
        <text fill="#f3d98a" fontSize="12.5" fontWeight="600" letterSpacing="3" fontFamily="var(--font-clash-display), sans-serif">
          <textPath href={`#${arcTop}`} startOffset="50%" textAnchor="middle">
            MSSN LAUTECH
          </textPath>
        </text>
        <text fill="#f3d98a" fontSize="12.5" fontWeight="600" letterSpacing="3" fontFamily="var(--font-clash-display), sans-serif">
          <textPath href={`#${arcBottom}`} startOffset="50%" textAnchor="middle" dominantBaseline="hanging">
            DAWRAH 2026
          </textPath>
        </text>
        <text x="117" y="667" fill="#f3d98a" fontSize="34" fontWeight="700" textAnchor="middle" style={{ fontFamily: arabicFont }}>
          دورة
        </text>
      </g>
    </svg>
  );
}
