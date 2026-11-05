export type Directorate = {
  slug: string;
  name: string;
  summary: string; // one line, used on cards
  description: string[]; // paragraphs for the directorate page
  activities: string[];
  icon: "dawah" | "academics" | "madrasah" | "sisters" | "welfare" | "halal" | "pr" | "editorial" | "ict";
  image?: { src: string; alt: string };
};

export const directorates: Directorate[] = [
  {
    slug: "dawah",
    name: "Da'wah",
    summary: "Lectures, Usrah and outreach, calling to Islam with wisdom.",
    description: [
      "The Da'wah Directorate leads the society's work of calling to Islam with wisdom and beautiful preaching. It organises the weekly Usrah, public lectures and outreach programmes on campus and in the Ogbomoso community.",
    ],
    activities: ["Weekly Al Usrah study circles", "Public lectures and seminars", "Jumu'ah and Ramadan programmes", "Community outreach"],
    icon: "dawah",
  },
  {
    slug: "academics",
    name: "Academics",
    summary: "Tutorials, mock CBT and an academic library to help members excel in their courses.",
    description: [
      "The Academics Directorate, led by the Director of Studies, helps members excel in their courses as part of their service to the Ummah. It runs tutorials for key courses, timed mock CBT examinations and study support ahead of each semester's exams.",
      "It also keeps an academic library for members, with course materials and past questions.",
    ],
    activities: ["Course tutorials", "Mock CBT examinations", "Course materials", "Past questions", "Academic library", "Exam preparation sessions", "Academic mentoring"],
    icon: "academics",
  },
  {
    slug: "madrasah",
    name: "Madrasah & Tahfeedh",
    summary: "Islamic studies classes and Qur'an memorisation.",
    description: [
      "The Madrasah & Tahfeedh Directorate teaches members the foundations of the deen through structured Madrasah classes in Arabic, Fiqh, Tawheed and Hadith, with regular Madrasah tests.",
      "Its Tahfeedh programme supports members to memorise and revise the Qur'an with correct Tajweed.",
    ],
    activities: ["Madrasah classes", "Qur'an memorisation (Tahfeedh)", "Tajweed and recitation", "Regular Madrasah tests"],
    icon: "madrasah",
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
    slug: "al-hilal",
    name: "Al-Hilal",
    summary: "The society's business venture, selling foodstuffs to members and the community.",
    description: [
      "Al-Hilal is the society's business venture. It sells foodstuffs to members and the wider campus community, and its proceeds support the society's work.",
    ],
    activities: ["Sale of foodstuffs", "Affordable food for members", "Bulk orders", "Supporting the society's projects"],
    icon: "halal",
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
    activities: ["Campus and LAUTECH news", "Friday Khutbah summaries", "World and current affairs", "Official publications", "Circle of Eloquence writing and speaking programme"],
    icon: "editorial",
  },
  {
    slug: "ict-media",
    name: "ICT & Media",
    summary: "Digital platforms, brand, media production and tech skills.",
    description: [
      "The ICT & Media Directorate runs the society's website, EdTech portal and databases, and manages its brand and design. It oversees social media, official broadcasts and MSSN Press, covers events like Al Usrah and Jihad Week with photos, video and live streams, and builds members' tech skills through bootcamps and digital study hubs.",
    ],
    activities: [
      "Digital infrastructure",
      "Brand and visual design",
      "Information dissemination",
      "Media production and archiving",
      "Tech capacity building",
    ],
    icon: "ict",
  },
];

export function getDirectorate(slug: string) {
  return directorates.find((d) => d.slug === slug) ?? null;
}
