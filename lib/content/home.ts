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

// SAMPLE — confirm the programme list with the Da'wah directorate.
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

export type DirectorateSummary = {
  slug: string;
  name: string;
  summary: string;
  image?: { src: string; alt: string };
};

// Directorates named in the PRD §3.1; summaries are SAMPLE copy.
export const directorates: DirectorateSummary[] = [
  { slug: "dawah", name: "Da'wah", summary: "Lectures, Usrah and outreach — calling to Islam with wisdom." },
  { slug: "sisters-circle", name: "Sisters' Circle", summary: "Programmes, mentorship and support for Muslim sisters." },
  { slug: "welfare", name: "Welfare", summary: "Housing, emergency support and counselling for members." },
  { slug: "pr", name: "Public Relations", summary: "The society's voice to the campus and wider community." },
  { slug: "editorial", name: "Editorial", summary: "MSSN Press — news, Khutbah summaries and publications." },
  { slug: "ict-media", name: "ICT & Media", summary: "Digital platforms, live broadcasts and media production." },
];

export type NewsItem = {
  slug: string;
  title: string;
  excerpt: string;
  date: string; // ISO
  image?: { src: string; alt: string };
};

// SAMPLE — replaced by MDX posts when MSSN Press is built (docs/DESIGN_REFERENCE.md §6).
export const latestNews: NewsItem[] = [
  {
    slug: "sample-exam-timetable",
    title: "Harmattan semester examination timetable released",
    excerpt: "What members need to know about the draft timetable and the upcoming mock CBT schedule.",
    date: "2026-09-24",
  },
  {
    slug: "sample-khutbah-summary",
    title: "Khutbah summary: Sincerity in seeking knowledge",
    excerpt: "This week's khutbah reminded students that intention shapes the value of every lecture and exam.",
    date: "2026-09-19",
  },
  {
    slug: "sample-orientation",
    title: "Welcome, fresh students: orientation weekend",
    excerpt: "Venues, times and what to bring for orientation weekend.",
    date: "2026-09-10",
  },
];
