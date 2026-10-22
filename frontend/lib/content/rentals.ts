// MSSN LAUTECH event rentals: everything on /rentals and the home-page band comes from here,
// so the executives can edit it without touching components.
//
// No prices on purpose. Every request is quoted on WhatsApp, and there is no form or backend.

import { whatsAppLink } from "@/lib/whatsapp";

/** Rental requests go to this WhatsApp number. Local Nigerian format; links derive the international form. */
export const rentalsWhatsApp = "08168624008";

/**
 * Optional extra contacts for rentals, shown only when filled in. Leave empty rather than
 * repeating the WhatsApp number: it is not advertised as a number to call.
 */
export const rentalsContact = {
  phone: "", // e.g. "0801 234 5678"
  email: "", // e.g. "rentals@example.org"
};

export type RentalItem = {
  name: string;
  /** How it is named in the WhatsApp message: "a quote for <quoteName> from MSSN LAUTECH". */
  quoteName: string;
  /** Quantity or availability, e.g. "About 200 chairs". Empty shows "Ask for availability". */
  availability?: string;
};

export type RentalCategory = {
  slug: string;
  name: string;
  summary: string;
  /** Key into the icon map in lib/content/rental-icons.ts. */
  icon: "tent" | "chair" | "decoration" | "cooking";
  /** How the category is named in the WhatsApp message. */
  quoteName: string;
  items: RentalItem[];
  /**
   * Photo for the card. Until one is supplied, a neutral placeholder block is shown.
   * Put the file in public/rentals/ and set e.g. { src: "/rentals/tents.jpg", alt: "White canopy tent set up for an event" }.
   */
  photo?: { src: string; alt: string };
};

export const rentalCategories: RentalCategory[] = [
  {
    slug: "tents",
    name: "Tents",
    summary: "Tents for outdoor events.",
    icon: "tent",
    quoteName: "tent rental",
    items: [{ name: "Tents", quoteName: "tent rental" }],
  },
  {
    slug: "chairs",
    name: "Chairs",
    summary: "Chairs to seat your guests.",
    icon: "chair",
    quoteName: "chair rental",
    items: [{ name: "Chairs", quoteName: "chair rental" }],
  },
  {
    slug: "decoration",
    name: "Decoration materials",
    summary: "Decoration materials to dress your venue.",
    icon: "decoration",
    quoteName: "decoration materials rental",
    items: [{ name: "Decoration materials", quoteName: "decoration materials rental" }],
  },
  {
    slug: "cooking",
    name: "Cooking materials",
    summary: "Gas cookers, pots and utensils for cooking at your event.",
    icon: "cooking",
    quoteName: "cooking materials rental",
    items: [
      { name: "Gas cookers", quoteName: "gas cooker rental" },
      { name: "Pots", quoteName: "pot rental" },
      { name: "Utensils", quoteName: "utensil rental" },
    ],
  },
];

export const NO_AVAILABILITY_NOTE = "Ask for availability";

export const QUOTE_LABEL = "Request a quote on WhatsApp";

/** wa.me link with the quote request typed in, e.g. "...a quote for tent rental from MSSN LAUTECH." */
export const quoteLink = (quoteName: string) =>
  whatsAppLink(rentalsWhatsApp, `Assalamu alaikum, I would like a quote for ${quoteName} from MSSN LAUTECH.`);

/** For the hero and closing call to action, where nothing in particular has been picked. */
export const generalQuoteName = "event rentals";

export const rentalsPage = {
  eyebrow: "Event rentals",
  title: "Rent what your event needs",
  intro:
    "MSSN LAUTECH rents out tents, chairs, decoration materials and cooking materials for your events. No prices to look up: request a quote on WhatsApp.",
};

/** The band on the home page. */
export const rentalsCta = {
  eyebrow: "Event rentals",
  title: "Planning an event? Rent from MSSN",
  body: "MSSN LAUTECH rents out tents, chairs, decoration materials and cooking materials for your events. Request a quote on WhatsApp.",
  action: { href: "/rentals", label: "See what you can rent" },
};

export const rentalSteps = [
  { title: "Pick what you need", body: "Choose from tents, chairs, decoration materials and cooking materials." },
  { title: "Send a quote request on WhatsApp", body: "Tap “Request a quote on WhatsApp”. The message is written for you; add your event date and send." },
  { title: "We confirm and arrange", body: "We confirm availability and arrange pickup or delivery with you." },
];

// PLACEHOLDER terms for the executives to write. A term whose body still starts with
// PLACEHOLDER is hidden from the page; the whole section appears once one is filled in.
export const PLACEHOLDER = "PLACEHOLDER:";

export const rentalTerms: { id: string; title: string; body: string }[] = [
  {
    id: "deposit",
    title: "Deposit",
    body: "PLACEHOLDER: whether a deposit is needed, how much, how it is paid and when it is refunded.",
  },
  {
    id: "delivery",
    title: "Delivery area",
    body: "PLACEHOLDER: where we deliver (campus, Ogbomoso, further?) and whether pickup is from a set location.",
  },
  {
    id: "returns",
    title: "Return condition and damage",
    body: "PLACEHOLDER: when items must be returned, the condition expected, and what happens if something is damaged or missing.",
  },
];

export const filledRentalTerms = () => rentalTerms.filter((t) => t.body.trim() !== "" && !t.body.trimStart().startsWith(PLACEHOLDER));

/** Only things we know: what is offered, how to ask, and that prices come by quote. */
export const rentalFaqs = [
  {
    q: "What can I rent from MSSN LAUTECH?",
    a: "Tents, chairs, decoration materials, and cooking materials: gas cookers, pots and utensils.",
  },
  {
    q: "How do I make a request?",
    a: "Tap “Request a quote on WhatsApp” on what you need. It opens WhatsApp with a message to MSSN LAUTECH already written. Add your event date and send it.",
  },
  {
    q: "How much does it cost?",
    a: "Prices are given by quote. Send a request on WhatsApp and we will reply with a quote for what you need.",
  },
];
