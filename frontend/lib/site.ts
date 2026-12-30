// Site-wide navigation and contact details, shared by the header and footer.

/** Production origin, used for canonical URLs, the sitemap and share images. */
export const siteUrl = "https://mssnlautech.org";
export const siteName = "MSSN LAUTECH";

/**
 * The staging site (staging.mssnlautech.org): demo data only, for the team to test changes before
 * they reach production. It shows a "Test site" banner and asks search engines to stay away.
 * Fixed at build time from NEXT_PUBLIC_SITE_ENV, set by the staging deploy.
 */
export const isStaging = process.env.NEXT_PUBLIC_SITE_ENV === "staging";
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
  phone: "+234 816 862 4008", // hotline
  address: "Ladoke Akintola University of Technology, Ogbomoso, Oyo State",
};

type SocialNetwork = "instagram" | "facebook" | "x" | "youtube" | "whatsapp" | "tiktok";

/** Hosts each network's profile link may point to. Links must be https. */
const socialHosts: Partial<Record<SocialNetwork, readonly string[]>> = {
  x: ["x.com", "twitter.com", "www.x.com", "www.twitter.com"],
  tiktok: ["www.tiktok.com", "tiktok.com"],
};

/** Throws unless `url` is empty (no link yet) or an https link on one of the network's allowed hosts. */
export function validateSocialUrl(network: SocialNetwork, url: string) {
  if (url === "") return url;
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error(`${network} link must use https: ${url}`);
  const hosts = socialHosts[network];
  if (hosts && !hosts.includes(parsed.hostname)) throw new Error(`${network} link must be on ${hosts.join(" or ")}: ${url}`);
  return url;
}

// Icons without a url show in the footer but aren't clickable.
export const socials: { network: SocialNetwork; url: string }[] = ([
  { network: "instagram", url: "https://www.instagram.com/mssnlautech/" },
  { network: "facebook", url: "https://www.facebook.com/people/Mssn-Lautech/61557194440979/" },
  { network: "x", url: "https://x.com/Mssn_LAUTECH" },
  { network: "tiktok", url: "https://www.tiktok.com/@mssn.lautech" },
  { network: "whatsapp", url: "https://whatsapp.com/channel/0029Vb5wrT09Gv7QJlIL3m3G" },
] as { network: SocialNetwork; url: string }[]).map((s) => ({ ...s, url: validateSocialUrl(s.network, s.url) }));
