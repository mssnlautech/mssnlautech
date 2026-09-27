// Directorates named in PRD §3.1. All descriptive copy is SAMPLE text for each
// directorate to review and replace.

export type Directorate = {
  slug: string;
  name: string;
  summary: string; // one line, used on cards
  description: string[]; // paragraphs for the directorate page
  activities: string[];
  icon: "dawah" | "sisters" | "welfare" | "pr" | "editorial" | "ict";
  image?: { src: string; alt: string };
};

export const directorates: Directorate[] = [
  {
    slug: "dawah",
    name: "Da'wah",
    summary: "Lectures, Usrah and outreach, calling to Islam with wisdom.",
    description: [
      "The Da'wah Directorate leads the society's work of calling to Islam with wisdom and beautiful preaching. It organises the weekly Usrah, public lectures and outreach programmes on campus and in the Ogbomoso community.",
      "The directorate also coordinates the academic tutorial programme, helping members excel in their courses as part of their service to the Ummah.",
    ],
    activities: ["Weekly Usrah study circles", "Public lectures and seminars", "Academic tutorials and mock CBT", "Community outreach"],
    icon: "dawah",
  },
  {
    slug: "sisters-circle",
    name: "Sisters' Circle",
    summary: "Programmes, mentorship and support for Muslim sisters.",
    description: [
      "The Sisters' Circle creates a supportive space for Muslim sisters at LAUTECH through dedicated study sessions, mentorship and wellbeing programmes.",
    ],
    activities: ["Sisters' Usrah", "Mentorship pairing", "Health and wellbeing sessions", "Skills workshops"],
    icon: "sisters",
  },
  {
    slug: "welfare",
    name: "Welfare",
    summary: "Housing, emergency support and counselling for members.",
    description: [
      "The Welfare Directorate looks after the wellbeing of members. It maintains a verified off-campus hostel directory, reviews requests for emergency support and connects members with trusted counsellors.",
    ],
    activities: ["Hostel finder directory", "Emergency assistance", "Confidential counselling", "Fresh students' support"],
    icon: "welfare",
  },
  {
    slug: "pr",
    name: "Public Relations",
    summary: "The society's voice to the campus and wider community.",
    description: [
      "The Public Relations Directorate manages the society's communication with members, the university and the wider community, including announcements and event publicity.",
    ],
    activities: ["Official announcements", "Event publicity", "Stakeholder relations", "Social media"],
    icon: "pr",
  },
  {
    slug: "editorial",
    name: "Editorial",
    summary: "MSSN Press: news, Khutbah summaries and publications.",
    description: [
      "The Editorial Board runs MSSN Press, covering campus news, weekly Khutbah summaries and analysis of world affairs, alongside the society's official publications.",
    ],
    activities: ["Campus and LAUTECH news", "Friday Khutbah summaries", "World and current affairs", "Official publications"],
    icon: "editorial",
  },
  {
    slug: "ict-media",
    name: "ICT & Media",
    summary: "Digital platforms, live broadcasts and media production.",
    description: [
      "The ICT & Media Directorate builds and runs the society's digital platforms, including this website, and produces photography, design and live broadcasts of Friday Khutbahs and major events.",
    ],
    activities: ["Web platform and member portal", "Live broadcasts", "Photography and design", "Technical support"],
    icon: "ict",
  },
];

export function getDirectorate(slug: string) {
  return directorates.find((d) => d.slug === slug) ?? null;
}
