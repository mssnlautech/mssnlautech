// SAMPLE answers for the FAQ page. The PR directorate should confirm each one,
// especially dues amounts, timelines and who to contact.

export type FaqGroup = { id: string; title: string; items: { q: string; a: string }[] };

export const faqGroups: FaqGroup[] = [
  {
    id: "membership",
    title: "Membership",
    items: [
      {
        q: "Who can join MSSN LAUTECH?",
        a: "Any Muslim student of Ladoke Akintola University of Technology, from 100 Level to final year, including direct entry and postgraduate students.",
      },
      {
        q: "How do I become a member?",
        a: "Create an account on the member portal with your school email and matric number, then pay the annual dues for the session. Your membership is active once your dues are recorded.",
      },
      {
        q: "How much are the annual dues?",
        a: "Dues are set each session by the executive council and are shown on the Dues & payments page of the portal. They fund welfare, Da'wah and learning programmes.",
      },
      {
        q: "Why do I need my school email and matric number?",
        a: "They confirm you are a LAUTECH student, keep one account per member, and let us issue tickets, CBT results and receipts to the right person.",
      },
    ],
  },
  {
    id: "portal",
    title: "Member portal",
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
