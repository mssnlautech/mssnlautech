// Executive directory (PRD §3.1), from the official "Meet the Executives" flyer for the
// 2026/2027 session. Faculty and departmental lists are still to be supplied by the
// General Secretary; empty groups show "will be published soon".

export const executivesSession = "2026/2027";

export type Executive = {
  office: string;
  name?: string;
  /** Department code and level as printed on the flyer, e.g. "CVE" and "500". */
  department?: string;
  level?: string;
  phone?: string; // local format, e.g. 09056248487
  portfolio?: string;
  photo?: { src: string; alt: string };
  email?: string;
  directorate?: string; // directorate slug, links the card to that page
  /** Picks the avatar icon. Set from which half of the official flyer the post is listed in. */
  gender?: "brother" | "sister";
};

/**
 * The name as shown on the site, with "Bro." or "Sis." in front. The title comes from `gender`,
 * so names above are stored plain and the two can never disagree. Use this wherever a name is shown.
 */
export function displayName(member: Executive) {
  if (!member.name) return undefined;
  if (member.gender === "sister") return `Sis. ${member.name}`;
  if (member.gender === "brother") return `Bro. ${member.name}`;
  return member.name;
}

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
    description: `The officers who lead the society for the ${executivesSession} session.`,
    members: [
      { office: "Ameer", name: "Isa Usama Ayodeji", department: "CVE", level: "500", phone: "09056248487", gender: "brother" },
      { office: "Naib Ameer", name: "Abdullah Abdulkabir", department: "PSG", level: "400", phone: "09157734099", gender: "brother" },
      { office: "Da'wah Coordinator I", name: "Abdulmojeed Ibrahim K.", department: "CPE", level: "400", phone: "08058509439", directorate: "dawah", gender: "brother" },
      { office: "Da'wah Coordinator II", name: "Zayyad Bakreen", department: "TPM", level: "400", phone: "09131965021", directorate: "dawah", gender: "brother" },
      { office: "General Secretary", name: "Abdullahi Adetunji", department: "PSG", level: "400", phone: "07082507305", gender: "brother" },
      { office: "Assistant General Secretary", name: "Olalere Mubarak O.", department: "CYB", level: "400", phone: "07040967338", gender: "brother" },
      { office: "PRO I (Male)", name: "Alli Abdulrasheed", department: "CSC", level: "400", phone: "07068026073", directorate: "pr", gender: "brother" },
      { office: "PRO II (Male)", name: "Ishola Fawaz", department: "CYB", level: "300", phone: "08052350516", directorate: "pr", gender: "brother" },
      { office: "Director of Studies", name: "Alli Abdulazeez A.", department: "NUD", level: "500", phone: "09043370137", directorate: "academics", gender: "brother" },
      { office: "Assistant Director of Studies", name: "Adedokun Habeeb", department: "PAC", level: "400", phone: "08084692562", directorate: "academics", gender: "brother" },
      { office: "Welfare I (Male)", name: "Hussain Issa Kehinde", department: "CPE", level: "500", phone: "09015752613", directorate: "welfare", gender: "brother" },
      { office: "Welfare II (Male)", name: "Qosim Habeebullah", department: "ESC", level: "300", phone: "09159966981", directorate: "welfare", gender: "brother" },
      { office: "Editor in Chief", name: "Muhammad Omoyeni", department: "CYB", level: "500", phone: "08030903162", directorate: "editorial", gender: "brother" },
      { office: "CMSSO", name: "Lawal Abdulraheem", department: "CYB", level: "500", phone: "08076484151", gender: "brother" },
      { office: "Financial Secretary", name: "Toheeb Abolanle", department: "ACC", level: "400", phone: "08061525369", gender: "brother" },
      { office: "Accommodation Officer I", name: "Abdullah Muhammad Hadi", department: "EEE", level: "400", phone: "08109042520", directorate: "welfare", gender: "brother" },
      { office: "Accommodation Officer II", name: "Yusuf Fawaz", department: "CVE", level: "300", phone: "07063142816", directorate: "welfare", gender: "brother" },
      { office: "Al-Hilal Chairman", name: "Lamidi Abdulbasit", department: "SOC", level: "300", phone: "07053955505", directorate: "al-hilal", gender: "brother" },
      { office: "Madrasah Coordinator", name: "Naheem Oyebamiji A.", department: "PSG", level: "400", phone: "09017005610", directorate: "madrasah", gender: "brother" },
      { office: "Tahfeedh Coordinator", name: "Lawal Umar", department: "BUD", level: "300", phone: "07048147005", directorate: "madrasah", gender: "brother" },
      { office: "ICT / Media Chairman", name: "Surajudeen M. Awwal", department: "CYB", level: "300", phone: "08076041327", directorate: "ict-media", gender: "brother" },
      { office: "AMO I", name: "Ayinde Ayomide Farhan", department: "PAM", level: "300", phone: "09112038763", gender: "brother" },
      { office: "AMO II", name: "Akinboro Ridwan", department: "EEE", level: "400", phone: "08112951407", gender: "brother" },
      { office: "Ameerah", name: "Haadi Aishah O.", department: "CPE", level: "500", phone: "09135824838", directorate: "sisters-circle", gender: "sister" },
      { office: "Naib Ameerah", name: "Adewusi Khodeejah O.", department: "BCH", level: "500", phone: "09049237021", directorate: "sisters-circle", gender: "sister" },
      // TODO: add the Secretary's phone number once it is supplied.
      { office: "Secretary, Sisters' Circle", name: "Yusuf Waliyyah Opeyemi", department: "PSG", level: "500", directorate: "sisters-circle", gender: "sister" },
      { office: "PRO I (Female)", name: "Abdulmajeed Nafeesah", department: "PSG", level: "500", phone: "08109886381", directorate: "pr", gender: "sister" },
      { office: "PRO II (Female)", name: "Ibrahim Hiqmah B.", department: "ACC", level: "200", phone: "08055972308", directorate: "pr", gender: "sister" },
      { office: "Treasurer", name: "Abdulrahman Nafeesah", department: "NUD", level: "400", phone: "08163127425", gender: "sister" },
      { office: "Welfare I (Female)", name: "Salman Muiza", department: "ELS", level: "400", phone: "08052545075", directorate: "welfare", gender: "sister" },
      { office: "Welfare II (Female)", name: "Shittu Aminah", department: "ANA", level: "200", phone: "08147735511", directorate: "welfare", gender: "sister" },
      { office: "Ex Officio (Male)", name: "Alimi Khaleef", department: "CYB", level: "500", phone: "09135479671", gender: "brother" },
      { office: "Ex Officio (Female)", name: "Abdulateef Aasiyah", department: "FDE", level: "500", phone: "08021035267", gender: "sister" },
    ],
  },
  {
    id: "faculty",
    title: "Faculty GCs",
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
