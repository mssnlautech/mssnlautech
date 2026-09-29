// Static homepage content for v1 (docs/DESIGN_REFERENCE.md §6: no CMS dependency).
// Items marked SAMPLE are placeholders to be replaced with content from the executives.

export type HeroSlide = {
  eyebrow: string;
  title: string;
  text: string;
  cta: { label: string; href: string };
  image?: { src: string; alt: string }; // event photography goes here once supplied
};

// SAMPLE
export const heroSlides: HeroSlide[] = [
  {
    eyebrow: "MSSN LAUTECH",
    title: "Faith, knowledge and service at LAUTECH",
    text: "The Muslim Students' Society of Nigeria, LAUTECH Branch a community of Muslim students striving for excellence in deen and dunya.",
    cta: { label: "About the society", href: "/about" },
  },
  {
    eyebrow: "Academics",
    title: "Tutorials and mock CBT exams every semester",
    text: "Structured tutorials and timed practice tests to help members excel in their courses.",
    cta: { label: "See upcoming events", href: "/events" },
  },
  {
    eyebrow: "MSSN Press",
    title: "News, Khutbah summaries and analysis",
    text: "Campus updates, Islamic knowledge and world affairs from the Editorial Board.",
    cta: { label: "Read MSSN Press", href: "/press" },
  },
];

// Qur'an 20:114 (Ta-Ha)
export const heroVerse = {
  arabic: "وَقُل رَّبِّ زِدْنِي عِلْمًا",
  translation: "And say, “My Lord, increase me in knowledge.”",
  reference: "Qur'an 20:114",
};

export const about =
  "MSSN LAUTECH is the LAUTECH branch of the Muslim Students' Society of Nigeria. We bring Muslim students together through Da'wah, learning, welfare and service — supporting members to grow in faith while excelling in their studies.";

export type ProgramGroup = {
  cadence: string;
  icon: "weekly" | "semester" | "annual";
  items: string[];
};

// SAMPLE — confirm the programme list with the Da'wah dixrectorate.
export const programs: ProgramGroup[] = [
  {
    cadence: "Weekly",
    icon: "weekly",
    items: ["Jumu'ah prayer and khutbah", "Usrah study circles", "Madrasah classes", "Sisters' Circle meetings"],
  },
  {
    cadence: "Every semester",
    icon: "semester",
    items: ["Academic tutorials", "Mock CBT examinations", "Fresh students' orientation", "Welfare outreach"],
  },
  {
    cadence: "Annual",
    icon: "annual",
    items: ["Jihad Week", "Annual public lecture", "Inter-faculty sports", "Ramadan programmes"],
  },
];
