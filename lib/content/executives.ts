// Executive directory (PRD §3.1), from the official "Meet the Executives" flyer for the
// 2026/2027 session, plus the Iseyin campus list. Faculty and departmental lists are still to be
// supplied by the General Secretary; empty groups show "will be published soon".
//
// Iseyin is an extension of the Central Executive Council in Ogbomoso, so office numbers run on
// across the two campuses: where Iseyin has a second seat for an office Ogbomoso holds once, the
// Ogbomoso seat is "I" and Iseyin's carry on from "II" (Naaibul Ameer I / II, and so on).
//
// Each row below is one office. A person who holds several offices has one row per office with
// the same name; the Executives page merges them into a single card.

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
 * so names are stored plain and the two can never disagree. Use this wherever a name is shown.
 */
export function displayName(member: { name?: string; gender?: Executive["gender"] }) {
  if (!member.name) return undefined;
  if (member.gender === "sister") return `Sis. ${member.name}`;
  if (member.gender === "brother") return `Bro. ${member.name}`;
  return member.name;
}

export type ExecutiveGroup = {
  id: "central" | "iseyin" | "faculty" | "departmental";
  title: string;
  description: string;
  /** Which campus the group serves, where that applies. Shown on directorate pages. */
  campus?: "Ogbomoso" | "Iseyin";
  members: Executive[];
};

export const executiveGroups: ExecutiveGroup[] = [
  {
    id: "central",
    title: "Central Executive Council",
    description: `The officers who lead the society for the ${executivesSession} session.`,
    campus: "Ogbomoso",
    members: [
      { office: "Ameer", name: "Isa Usama Ayodeji", department: "CVE", level: "500", phone: "09056248487", gender: "brother" },
      { office: "Naaibul Ameer I", name: "Abdullah Abdulkabir", department: "PSG", level: "400", phone: "09157734099", gender: "brother" },
      { office: "Da'wah Coordinator I", name: "Abdulmojeed Ibrahim K.", department: "CPE", level: "400", phone: "08058509439", directorate: "dawah", gender: "brother" },
      { office: "Da'wah Coordinator II", name: "Zayyad Bakreen", department: "TPM", level: "400", phone: "09131965021", directorate: "dawah", gender: "brother" },
      { office: "General Secretary", name: "Abdullahi Adetunji", department: "PSG", level: "400", phone: "07082507305", gender: "brother" },
      { office: "Assistant General Secretary I", name: "Olalere Mubarak O.", department: "CYB", level: "400", phone: "07040967338", gender: "brother" },
      { office: "PRO I (Male)", name: "Alli Abdulrasheed", department: "CSC", level: "400", phone: "07068026073", directorate: "pr", gender: "brother" },
      { office: "PRO II (Male)", name: "Ishola Fawaz", department: "CYB", level: "300", phone: "08052350516", directorate: "pr", gender: "brother" },
      { office: "Director of Studies", name: "Alli Abdulazeez A.", department: "NUD", level: "500", phone: "09043370137", directorate: "academics", gender: "brother" },
      { office: "Assistant Director of Studies I", name: "Adedokun Habeeb", department: "PAC", level: "400", phone: "08084692562", directorate: "academics", gender: "brother" },
      { office: "Welfare I (Male)", name: "Hussain Issa Kehinde", department: "CPE", level: "500", phone: "09015752613", directorate: "welfare", gender: "brother" },
      { office: "Welfare II (Male)", name: "Qosim Habeebullah", department: "ESC", level: "300", phone: "09159966981", directorate: "welfare", gender: "brother" },
      { office: "Editor in Chief", name: "Muhammad Omoyeni", department: "CYB", level: "500", phone: "08030903162", directorate: "editorial", gender: "brother" },
      { office: "CMSSO I", name: "Lawal Abdulraheem", department: "CYB", level: "500", phone: "08076484151", gender: "brother" },
      { office: "Financial Secretary I", name: "Toheeb Abolanle", department: "ACC", level: "400", phone: "08061525369", gender: "brother" },
      { office: "Accommodation Officer I", name: "Abdullah Muhammad Hadi", department: "EEE", level: "400", phone: "08109042520", directorate: "welfare", gender: "brother" },
      { office: "Accommodation Officer II", name: "Yusuf Fawaz", department: "CVE", level: "300", phone: "07063142816", directorate: "welfare", gender: "brother" },
      { office: "Al-Hilal Chairman I", name: "Lamidi Abdulbasit", department: "SOC", level: "300", phone: "07053955505", directorate: "al-hilal", gender: "brother" },
      { office: "Madrasah Coordinator I", name: "Naheem Oyebamiji A.", department: "PSG", level: "400", phone: "09017005610", directorate: "madrasah", gender: "brother" },
      { office: "Tahfeedh Coordinator I", name: "Lawal Umar", department: "BUD", level: "300", phone: "07048147005", directorate: "madrasah", gender: "brother" },
      { office: "ICT / Media Chairman", name: "Surajudeen M. Awwal", department: "CYB", level: "300", phone: "08076041327", directorate: "ict-media", gender: "brother" },
      { office: "AMO I", name: "Ayinde Ayomide Farhan", department: "PAM", level: "300", phone: "09112038763", gender: "brother" },
      { office: "AMO II", name: "Akinboro Ridwan", department: "EEE", level: "400", phone: "08112951407", gender: "brother" },
      { office: "Ameerah", name: "Haadi Aishah O.", department: "CPE", level: "500", phone: "09135824838", directorate: "sisters-circle", gender: "sister" },
      { office: "Naaibatul Ameerah I", name: "Adewusi Khodeejah O.", department: "BCH", level: "500", phone: "09049237021", directorate: "sisters-circle", gender: "sister" },
      // TODO: add the Secretary's phone number once it is supplied.
      { office: "Secretary, Sisters' Circle I", name: "Yusuf Waliyyah Opeyemi", department: "PSG", level: "500", directorate: "sisters-circle", gender: "sister" },
      { office: "PRO I (Female)", name: "Abdulmajeed Nafeesah", department: "PSG", level: "500", phone: "08109886381", directorate: "pr", gender: "sister" },
      { office: "PRO II (Female)", name: "Ibrahim Hiqmah B.", department: "ACC", level: "200", phone: "08055972308", directorate: "pr", gender: "sister" },
      { office: "Treasurer I", name: "Abdulrahman Nafeesah", department: "NUD", level: "400", phone: "08163127425", gender: "sister" },
      { office: "Welfare I (Female)", name: "Salman Muiza", department: "ELS", level: "400", phone: "08052545075", directorate: "welfare", gender: "sister" },
      { office: "Welfare II (Female)", name: "Shittu Aminah", department: "ANA", level: "200", phone: "08147735511", directorate: "welfare", gender: "sister" },
      { office: "Ex Officio I (Male)", name: "Alimi Khaleef", department: "CYB", level: "500", phone: "09135479671", gender: "brother" },
      { office: "Ex Officio I (Female)", name: "Abdulateef Aasiyah", department: "FDE", level: "500", phone: "08021035267", gender: "sister" },
    ],
  },
  {
    id: "iseyin",
    title: "Iseyin Campus Executives",
    description: `Iseyin is an extension of the Central Executive Council in Ogbomoso. These officers lead the society at the Iseyin campus for the ${executivesSession} session.`,
    campus: "Iseyin",
    // From the Iseyin list. Names are as printed there (departments are Iseyin campus codes).
    // Genders for the Bro./Sis. titles are taken from the office where it says Male/Female and
    // otherwise from the name; correct a row's `gender` here if one is wrong.
    members: [
      { office: "Naaibul Ameer II", name: "Habeeblahi Abdwasii", department: "ANB", level: "400", phone: "08148024751", gender: "brother" },
      { office: "Da'wah Coordinator III", name: "AbdulAzeez Kamaldeen", department: "AEC", level: "300", phone: "07025433569", directorate: "dawah", gender: "brother" },
      { office: "Da'wah Coordinator IV", name: "Nasirudeen Shittu", department: "AER", level: "400", phone: "08071001752", directorate: "dawah", gender: "brother" },
      { office: "Da'wah Coordinator V", name: "Olanite AbdulGhonny", department: "APH", level: "400", phone: "08084002972", directorate: "dawah", gender: "brother" },
      { office: "Madrasah Coordinator II", name: "Odunoye AbdQoyum", department: "APH", level: "300", directorate: "madrasah", gender: "brother" },
      { office: "Madrasah Coordinator III", name: "AbdulAzeez Kamaldeen", department: "AEC", level: "300", phone: "07025433569", directorate: "madrasah", gender: "brother" },
      { office: "Tahfeedh Coordinator II", name: "AbdulAzeez Kamaldeen", department: "AEC", level: "300", phone: "07025433569", directorate: "madrasah", gender: "brother" },
      { office: "Assistant General Secretary II", name: "Abdullahi Abass", department: "APH", level: "500", gender: "brother" },
      { office: "PRO III (Male)", name: "Odunoye AbdQoyum", department: "APH", level: "300", directorate: "pr", gender: "brother" },
      { office: "PRO IV (Male)", name: "Adejumo AbdulQudus", department: "AER", level: "400", directorate: "pr", gender: "brother" },
      { office: "Assistant Director of Studies II", name: "Saminu Uthman", department: "ANB", level: "500", phone: "09066677056", directorate: "academics", gender: "brother" },
      { office: "Assistant Director of Studies III", name: "Hamzat Mubarak", department: "ANB", level: "500", phone: "08074820826", directorate: "academics", gender: "brother" },
      { office: "Welfare III (Male)", name: "Okunlola Abd Hameed", department: "AER", level: "400", directorate: "welfare", gender: "brother" },
      { office: "Welfare IV (Male)", name: "Adejumo AbdulQudus", department: "AER", level: "400", directorate: "welfare", gender: "brother" },
      { office: "ICT / Media Officer (Male)", name: "Odunoye AbdQoyum", department: "APH", level: "300", directorate: "ict-media", gender: "brother" },
      { office: "ICT / Media Officer (Female)", name: "Raji Fathia", department: "AEC", level: "400", phone: "08167335795", directorate: "ict-media", gender: "sister" },
      { office: "CMSSO II", name: "Saminu Uthman", department: "ANB", level: "500", phone: "09066677056", gender: "brother" },
      { office: "CMSSO III", name: "AbdulAzeez Yusau", department: "CEP", level: "300", gender: "brother" },
      { office: "Financial Secretary II", name: "Hamzat Mubarak", department: "ANB", level: "500", phone: "08074820826", gender: "brother" },
      { office: "Accommodation Officer III", name: "Rasheed Uthman", department: "APH", level: "500", phone: "08158597105", directorate: "welfare", gender: "brother" },
      { office: "Accommodation Officer IV", name: "Sodiq Lawal", department: "FAQ", level: "400", phone: "07037987601", directorate: "welfare", gender: "brother" },
      { office: "Al-Hilal Chairman II", name: "Nasirudeen Shittu", department: "AER", level: "400", phone: "08071001752", directorate: "al-hilal", gender: "brother" },
      { office: "AMO III", name: "Najimudeen Zainab", department: "APH", level: "400", phone: "09161383455", gender: "sister" },
      { office: "AMO IV", name: "Isiak Zainab", department: "APH", level: "400", phone: "08148920242", gender: "sister" },
      { office: "Naaibatul Ameerah II", name: "Oladotun Maryam", department: "ANB", level: "500", phone: "08142659997", directorate: "sisters-circle", gender: "sister" },
      { office: "Secretary, Sisters' Circle II", name: "Abdulrasheed Firdaus", department: "AEC", level: "400", directorate: "sisters-circle", gender: "sister" },
      { office: "Secretary, Sisters' Circle III", name: "Fadheelah Mashopa", department: "CEP", level: "300", directorate: "sisters-circle", gender: "sister" },
      { office: "PRO III (Female)", name: "Raji Fathia", department: "AEC", level: "400", phone: "08167335795", directorate: "pr", gender: "sister" },
      { office: "PRO IV (Female)", name: "Omotosho Waseelah", department: "AEC", level: "300", directorate: "pr", gender: "sister" },
      { office: "Treasurer II", name: "Zeenat Abdulazeez", department: "CPS", level: "400", phone: "08126842606", gender: "sister" },
      { office: "Treasurer III", name: "Idowu Maymunah", department: "APH", level: "400", gender: "sister" },
      { office: "Welfare III (Female)", name: "Ogundimu Barakat", department: "FAQ", level: "400", phone: "09065146720", directorate: "welfare", gender: "sister" },
      { office: "Welfare IV (Female)", name: "Akande Hanat", department: "AEC", level: "300", phone: "09044015758", directorate: "welfare", gender: "sister" },
      { office: "Ex Officio II (Male)", name: "Abdullahi Musa", department: "APH", level: "500", phone: "08146361325", gender: "brother" },
      { office: "Ex Officio II (Female)", name: "Ameerah Oseni", gender: "sister" },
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

/** One person, with every office they hold. What a card on the Executives page shows. */
export type ExecutiveCardData = {
  key: string;
  name?: string;
  offices: { office: string; directorate?: string }[];
  department?: string;
  level?: string;
  phone?: string;
  portfolio?: string;
  photo?: Executive["photo"];
  email?: string;
  gender?: Executive["gender"];
};

const personKey = (name: string) => name.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Merges rows for the same person (same name) into one card listing all their offices, in the
 * order they first appear. Details are taken from the person's first row. Offices with no name
 * yet each stay their own "To be announced" card.
 */
export function toCards(members: Executive[]): ExecutiveCardData[] {
  const cards = new Map<string, ExecutiveCardData>();
  for (const m of members) {
    const key = m.name ? `person:${personKey(m.name)}` : `office:${m.office}`;
    const office = { office: m.office, directorate: m.directorate };
    const existing = cards.get(key);
    if (!existing) {
      cards.set(key, {
        key,
        name: m.name,
        offices: [office],
        department: m.department,
        level: m.level,
        phone: m.phone,
        portfolio: m.portfolio,
        photo: m.photo,
        email: m.email,
        gender: m.gender,
      });
      continue;
    }
    existing.offices.push(office);
    existing.department ??= m.department;
    existing.level ??= m.level;
    existing.phone ??= m.phone;
    existing.portfolio ??= m.portfolio;
    existing.photo ??= m.photo;
    existing.email ??= m.email;
    existing.gender ??= m.gender;
  }
  return [...cards.values()];
}

/** The executives who lead a directorate, grouped by campus (empty groups left out). */
export function directorateLeads(slug: string) {
  return executiveGroups
    .map((g) => ({ campus: g.campus, members: g.members.filter((m) => m.directorate === slug) }))
    .filter((g) => g.members.length > 0);
}
