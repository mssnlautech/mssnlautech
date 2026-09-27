// Executive directory (PRD §3.1). Offices come from the PRD; names, photos and
// contact links are to be supplied by the General Secretary. Entries without a
// name show as "To be announced".

export type Executive = {
  office: string;
  name?: string;
  portfolio?: string;
  photo?: { src: string; alt: string };
  email?: string;
  directorate?: string; // directorate slug, links the card to that page
};

export type ExecutiveGroup = {
  id: "central" | "faculty" | "departmental";
  title: string;
  description: string;
  members: Executive[];
};

export const executiveGroups: ExecutiveGroup[] = [
  {
    id: "central",
    title: "Central Executive Council",
    description: "The officers who lead the society for the current session.",
    members: [
      { office: "Amir" },
      { office: "Amirah" },
      { office: "General Secretary" },
      { office: "Financial Secretary" },
      { office: "Public Relations Officer", directorate: "pr" },
      { office: "ICT & Media Chairman", directorate: "ict-media" },
      { office: "Da'wah / Tutorial Chair", directorate: "dawah" },
      { office: "Madrasah Admin" },
      { office: "Welfare Director", directorate: "welfare" },
    ],
  },
  {
    id: "faculty",
    title: "Faculty Amirs",
    description: "Representatives who lead the society's work in each faculty.",
    members: [],
  },
  {
    id: "departmental",
    title: "Departmental Representatives",
    description: "Members who represent the society in each department.",
    members: [],
  },
];
