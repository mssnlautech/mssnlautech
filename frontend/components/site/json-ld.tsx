import { contact, siteName, siteUrl, socials } from "@/lib/site";

/** Structured data for search engines (schema.org JSON-LD). */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      // Escape "<" so content can never close the script tag early.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

/** The branch as a schema.org Organization, used on its own and as publisher/organizer. */
export const organization = {
  "@type": "Organization",
  "@id": `${siteUrl}/#organization`,
  name: siteName,
  alternateName: "Muslim Students' Society of Nigeria, LAUTECH Branch",
  url: siteUrl,
  logo: `${siteUrl}/brand/mssn-logo.png`,
  email: contact.email,
  telephone: contact.phone,
  address: {
    "@type": "PostalAddress",
    streetAddress: "Ladoke Akintola University of Technology",
    addressLocality: "Ogbomoso",
    addressRegion: "Oyo State",
    addressCountry: "NG",
  },
  sameAs: socials.filter((s) => s.url).map((s) => s.url),
};
