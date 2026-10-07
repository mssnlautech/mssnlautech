// SAMPLE Privacy Policy and Terms of Use. Written to match what the platform actually
// collects, but they must be reviewed by the executive council (and ideally someone
// familiar with the Nigeria Data Protection Act 2023) before launch.

export type LegalSection = {
  id: string;
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
};

export type LegalDoc = {
  title: string;
  summary: string;
  updated: string; // YYYY-MM-DD
  sections: LegalSection[];
};

export const privacyPolicy: LegalDoc = {
  title: "Privacy Policy",
  summary: "What we collect, why we collect it, and the choices you have.",
  updated: "2026-09-29",
  sections: [
    {
      id: "who-we-are",
      heading: "Who we are",
      paragraphs: [
        "This website and member portal are run by the Muslim Students' Society of Nigeria, LAUTECH Branch (“MSSN LAUTECH”, “we”). We are responsible for the personal data you share with us here, and we handle it in line with the Nigeria Data Protection Act 2023.",
      ],
    },
    {
      id: "what-we-collect",
      heading: "What we collect",
      bullets: [
        "Account details: full name, school email, matric number and password (stored only as a secure hash).",
        "Student details: faculty, department, level, gender and the area where you live.",
        "Activity in the portal: event registrations and tickets, CBT attempts and scores, dues and payment records.",
        "Hostel requests: your preferred area, room type, budget, move-in time, WhatsApp number and any notes you add.",
        "Basic technical data such as your browser type and pages visited, used to keep the site secure and working.",
      ],
    },
    {
      id: "why",
      heading: "Why we use it",
      bullets: [
        "To confirm you are a LAUTECH student and manage your membership.",
        "To run programmes: issue event tickets, deliver CBT tests and results, and record dues.",
        "To provide welfare support, such as matching you with a verified hostel.",
        "To contact you about the society's activities. You can ask us to stop non-essential messages at any time.",
      ],
      paragraphs: ["We rely on your consent and on our legitimate interest in running the society for its members. We never sell your data."],
    },
    {
      id: "on-your-device",
      heading: "Data kept on your device",
      paragraphs: [
        "Your GPA planner courses and your choice to hide your CGPA are saved in your own browser, not on our servers. Clearing your browser data removes them. Signing in uses a cookie that keeps you logged in; we do not use advertising or tracking cookies.",
      ],
    },
    {
      id: "sharing",
      heading: "Who can see it",
      bullets: [
        "Executives see only what their role needs. For example, the Welfare Directorate sees hostel requests, and the Treasurer sees dues records.",
        "Payment providers (such as Paystack or Flutterwave) process online payments. We never see or store your card details.",
        "Hosting and email providers that run the platform for us, under agreements to protect your data.",
        "Authorities, only where the law requires it.",
      ],
    },
    {
      id: "retention",
      heading: "How long we keep it",
      paragraphs: [
        "We keep your account while you are a member and for one session after you graduate or leave, then delete or anonymise it. Payment records are kept longer where needed for the society's accounts. Hostel requests are deleted one session after they are closed.",
      ],
    },
    {
      id: "your-rights",
      heading: "Your rights",
      bullets: [
        "See the personal data we hold about you.",
        "Correct details that are wrong. Most can be changed on your Profile page.",
        "Ask us to delete your data or stop using it.",
        "Withdraw consent at any time, without affecting what we did before.",
        "Complain to the Nigeria Data Protection Commission (NDPC) if you think we have mishandled your data.",
      ],
    },
    {
      id: "security",
      heading: "Keeping it safe",
      paragraphs: [
        "Passwords are hashed, connections are encrypted, and access to member records is limited to executives who need it. No system is perfectly secure, so please use a strong password and never share it. If we learn of a breach that affects you, we will tell you.",
      ],
    },
    {
      id: "changes",
      heading: "Changes to this policy",
      paragraphs: ["We may update this policy. The date at the top shows when it last changed, and we will announce significant changes to members."],
    },
  ],
};

export const termsOfUse: LegalDoc = {
  title: "Terms of Use",
  summary: "The rules for using the MSSN LAUTECH website and member portal.",
  updated: "2026-09-29",
  sections: [
    {
      id: "agreement",
      heading: "Using this site",
      paragraphs: [
        "By using this website or creating a member account, you agree to these terms. If you do not agree, please do not use the portal.",
      ],
    },
    {
      id: "accounts",
      heading: "Your account",
      bullets: [
        "Accounts are for Muslim students of LAUTECH. Register with your own school email and matric number.",
        "Keep your password private. You are responsible for activity on your account.",
        "One account per member. Do not create accounts for, or share accounts with, other people.",
        "Tell the General Secretary if your details change or you think your account has been misused.",
      ],
    },
    {
      id: "conduct",
      heading: "Conduct",
      paragraphs: ["Use the platform in line with Islamic manners and the university's rules. In particular, do not:"],
      bullets: [
        "Cheat in CBT tests, share questions while a test is open, or take a test for someone else.",
        "Copy, resell or transfer event tickets.",
        "Submit false information, including false hostel or welfare requests.",
        "Try to break, overload or access parts of the platform you are not allowed to.",
      ],
    },
    {
      id: "payments",
      heading: "Dues and payments",
      paragraphs: [
        "Dues and Sadaqah are paid through a third-party payment provider. Dues are not refundable once a session has started, except where the executive council decides otherwise. Keep your receipt as proof of payment.",
      ],
    },
    {
      id: "hostels",
      heading: "Hostel finder",
      paragraphs: [
        "The Welfare Directorate shares hostel options in good faith, but MSSN LAUTECH is not a landlord or agent and is not a party to any tenancy. Inspect accommodation yourself and pay the landlord or caretaker directly. MSSN is not responsible for agreements you make with landlords.",
      ],
    },
    {
      id: "content",
      heading: "Content",
      paragraphs: [
        "Articles, CBT questions, logos and other content on this site belong to MSSN LAUTECH or their authors. You may share links and quote short passages with credit, but do not republish content without permission.",
      ],
    },
    {
      id: "suspension",
      heading: "Suspending accounts",
      paragraphs: [
        "The executive council may suspend or close an account that breaks these terms. Where possible, we will explain why and give you a chance to respond.",
      ],
    },
    {
      id: "disclaimer",
      heading: "No guarantees",
      paragraphs: [
        "We work to keep the platform accurate and available, but it is provided as is. Prayer times are calculated and may differ slightly from your local mosque; CBT tests are practice and do not affect your university results.",
      ],
    },
    {
      id: "changes",
      heading: "Changes to these terms",
      paragraphs: ["We may update these terms. The date at the top shows when they last changed. Continuing to use the platform means you accept the updated terms."],
    },
  ],
};
