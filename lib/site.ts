// Site-wide navigation and contact details, shared by the header and footer.

export const mainNav = [
  { href: "/about", label: "About" },
  { href: "/press", label: "MSSN Press" },
  { href: "/events", label: "Events" },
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
  email: "",
  phone: "+234 816 862 4008", // hotline, from the 2026/2027 executives flyer
  address: "Ladoke Akintola University of Technology, Ogbomoso, Oyo State",
};

export const socials: { network: "instagram" | "facebook" | "x" | "youtube" | "whatsapp" | "tiktok"; url: string }[] = [
  // { network: "instagram", url: "https://instagram.com/..." },
];
