// SAMPLE answers for the FAQ page. The PR directorate should confirm each one,
// especially dues amounts, timelines and who to contact.

import { features } from "@/lib/features";

type FaqItem = {
  q: string;
  a: string;
  /** Answer to show instead while the member portal isn't released. */
  beforePortal?: string;
  /** Hide this question entirely while the member portal isn't released. */
  portalOnly?: boolean;
};

export type FaqGroup = { id: string; title: string; portalOnly?: boolean; items: FaqItem[] };

const allFaqGroups: FaqGroup[] = [
  {
    id: "membership",
    title: "Membership",
    items: [
      {
        q: "Who is eligible to join MSSN LAUTECH? Do I need to belong to a specific group?",
        a: "MSSN LAUTECH is the central, unifying umbrella body for all Muslim students on campus. We do not operate on sectarian, tribal or factional lines. As long as you are a Muslim student at LAUTECH, this is your home. Our programmes are designed to unite the Ummah upon the foundational teachings of the Qur'an and the Sunnah, fostering brotherhood and sisterhood across the entire campus.",
      },
      {
        q: "What are the core values and teachings of MSSN LAUTECH?",
        a: "Our core values are rooted in academic excellence, moral uprightness and peaceful coexistence. We strictly promote the pristine Islamic principle of Wasatiyyah (moderation and balance). MSSN LAUTECH is fully recognised by the university administration, and we actively encourage our members to be law-abiding citizens, top-performing students and positive contributors to the university community and society at large.",
      },
      {
        q: "How does the society interact with the rest of the campus community?",
        a: "Islam teaches excellent character (Akhlaq) towards everyone, and that is what we practise. We pride ourselves on being an open, welcoming and highly supportive community. Whether through our open academic tutorials, welfare assistance or campus-wide community service, our doors and resources are open to help students collaborate, learn and grow together without prejudice.",
      },
      {
        q: "How do I become a member? Are there registration forms I need to buy?",
        a: "Membership is completely free! There are absolutely no registration forms to buy to become a member. Every Muslim student admitted into LAUTECH is automatically recognised as a member of the society. Simply sign up on our digital portal to create your free member profile and start enjoying access to our EdTech tools, study hubs and welfare programmes. While membership is free, members can voluntarily pay their annual society dues through the portal to support our projects, but this is entirely different from buying a form to join.",
        beforePortal: "Membership is completely free! There are absolutely no registration forms to buy to become a member. Every Muslim student admitted into LAUTECH is automatically recognised as a member of the society. Online sign-up for your free member profile is coming soon. While membership is free, members can voluntarily pay their annual society dues to support our projects, but this is entirely different from buying a form to join.",
      },
      {
        q: "How much are the annual dues?",
        a: "Dues are set each session by the executive council and are shown on the Dues & payments page of the portal. They fund welfare, Da'wah and learning programmes.",
        beforePortal: "Dues are set each session by the executive council; ask the Financial Secretary for this session's amount. They fund welfare, Da'wah and learning programmes.",
      },
      {
        q: "Why do I need my school email and matric number?",
        a: "They confirm you are a LAUTECH student, keep one account per member, and let us issue tickets, CBT results and receipts to the right person.",
        portalOnly: true,
      },
    ],
  },
  {
    id: "portal",
    title: "Member portal",
    portalOnly: true,
    items: [
      {
        q: "I forgot my password. What do I do?",
        a: "Use “Forgot password” on the sign-in page. We'll email a reset link to your school email.",
      },
      {
        q: "Can I change my matric number or email?",
        a: "Not yourself. Contact the General Secretary, who will verify the change and update your record.",
      },
      {
        q: "Is my GPA visible to anyone else?",
        a: "No. The GPA planner saves your courses on your own device, and you can hide your CGPA on screen with the eye button.",
      },
      {
        q: "How do CBT tests work?",
        a: "Tutorial and Madrasah tests are in the CBT section of the portal. Some open at a set time, others any time. Each test is timed, and your score, answers and explanations appear as soon as you submit.",
      },
    ],
  },
  {
    id: "events",
    title: "Events & programmes",
    items: [
      {
        q: "How do I register for an event?",
        a: "Open the event on the Events page and tap Register. Your QR ticket appears under Events & tickets in the portal. Show it at the entrance.",
        beforePortal: "Events that need registration say so on their page. Online registration with QR tickets is coming soon; until then, register through your directorate or Faculty GC.",
      },
      {
        q: "Are sisters' programmes separate?",
        a: "The Sisters' Circle runs dedicated programmes for sisters. General events have separate seating for brothers and sisters.",
      },
      {
        q: "Can non-members attend lectures?",
        a: "Yes. Public lectures and Jumu'ah are open to everyone. Some programmes, like tutorials and mock CBTs, are for registered members.",
      },
    ],
  },
  {
    id: "welfare",
    title: "Welfare & hostels",
    items: [
      {
        q: "Can MSSN help me find a hostel?",
        a: "Yes. The Welfare Directorate keeps a verified list of hostels around campus. Send a request from the Hostel page in the member portal and Welfare will contact you with options.",
        beforePortal: "Yes. The Welfare Directorate keeps a verified list of hostels around campus. Online hostel requests are coming soon; until then, contact a Welfare or Accommodation officer on the Executives page.",
      },
      {
        q: "Does MSSN collect rent or agent fees?",
        a: "No. Always inspect a room in person and pay the landlord or caretaker directly. MSSN never asks you to pay rent or fees to an executive.",
      },
      {
        q: "I'm facing an emergency. Who can help?",
        a: "Reach out to the Welfare Directorate. Requests for emergency support are reviewed in confidence.",
      },
    ],
  },
];

/** The FAQ as it should appear now, with portal questions adjusted to whether the portal is released. */
export const faqGroups: FaqGroup[] = allFaqGroups
  .filter((g) => features.memberPortal || !g.portalOnly)
  .map((g) => ({
    ...g,
    items: g.items
      .filter((i) => features.memberPortal || !i.portalOnly)
      .map((i) => (features.memberPortal || !i.beforePortal ? i : { ...i, a: i.beforePortal })),
  }));
