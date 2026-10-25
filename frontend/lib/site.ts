// Site-wide navigation and contact details, shared by the header and footer.

/** Production origin, used for canonical URLs, the sitemap and share images. */
export const siteUrl = "https://mssnlautech.org";
export const siteName = "MSSN LAUTECH";
export const siteDescription =
  "The Muslim Students' Society of Nigeria, LAUTECH Branch — news, events, welfare and learning for Muslim students at LAUTECH, Ogbomoso.";

export const mainNav = [
  { href: "/about", label: "About" },
  { href: "/press", label: "MSSN Press" },
  { href: "/events", label: "Events" },
  { href: "/rentals", label: "Rentals" },
  { href: "/directorate", label: "Directorates" },
  { href: "/executives", label: "Executives" },
] as const;

export const supportNav = [
  { href: "/faq", label: "FAQ" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
] as const;

// TODO: fill in from the PR directorate. Entries left empty are not rendered.
export const contact = {
  email: "mssnlautech01@gmail.com",
  phone: "+234 816 862 4008", // hotline, from the 2026/2027 executives flyer
  address: "Ladoke Akintola University of Technology, Ogbomoso, Oyo State",
};

// Icons without a url show in the footer but aren't clickable. TODO: X and TikTok links.
export const socials: { network: "instagram" | "facebook" | "x" | "youtube" | "whatsapp" | "tiktok"; url: string }[] = [
  { network: "instagram", url: "https://www.instagram.com/mssnlautech/" },
  { network: "facebook", url: "https://www.facebook.com/people/Mssn-Lautech/61557194440979/" },
  { network: "x", url: "" }, // TODO: the profile link, e.g. https://x.com/<handle>
  { network: "tiktok", url: "" },
  { network: "whatsapp", url: "https://whatsapp.com/channel/0029Vb5wrT09Gv7QJlIL3m3G" },
];
