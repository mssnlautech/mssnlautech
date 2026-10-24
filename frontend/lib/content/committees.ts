// The society's committees, from the constitution (Section 1: Standing Committees, and
// Sub-section 1: Ad Hoc Committees). Shown on the About page. Edit here when the constitution
// changes; the wording is lightly tidied from the source text, not reinterpreted.

export const committeesIntro =
  "For effective administration of the society, these committees work in their specified areas and give regular reports to the Central Executive Council.";

export type StandingCommittee = {
  name: string;
  chair: string;
  /** Who else sits on it, when the constitution says. */
  members?: string;
  duties: string[];
};

export const standingCommittees: StandingCommittee[] = [
  {
    name: "STF Committee",
    chair: "Naibul Amir",
    members: "The Amir is an automatic member.",
    duties: ["Plans and runs the Special Training Forum (STF) for members."],
  },
  {
    name: "Programme Planning Committee",
    chair: "Da'wah Coordinator I",
    duties: [
      "Plans lectures and appoints lecturers for the society's programmes.",
      "Plans special programmes such as Jihad Week and Orientation Week.",
      "Produces and shares the line-up of activities for the society's programmes.",
      "Organises and monitors functional Arabic classes.",
      "The Amir, as chairman of the Implementation Committee, appoints the members for the Jihad Week and Orientation Week programmes.",
    ],
  },
  {
    name: "Fund Raising Committee",
    chair: "Financial Secretary",
    duties: [
      "Makes an annual budget for the society.",
      "Collects semester dues and any other dues from members.",
      "Seeks financial assistance from philanthropists and through other lawful means.",
    ],
  },
  {
    name: "Publicity and Mobilisation Committee",
    chair: "PRO II (Male)",
    members: "Department and hostel representatives, or members chosen by the executives.",
    duties: [
      "Builds and monitors an efficient, lasting information network to mobilise members for the society's programmes.",
      "Publicises the society's programmes through mass media, posters and more.",
    ],
  },
  {
    name: "Committee for Non-Undergraduate Students",
    chair: "PRO I (Male)",
    duties: ["Plans, monitors and runs the programmes for non-undergraduate students."],
  },
  {
    name: "Welfare Committee",
    chair: "Welfare Officer (Male)",
    members: "The Welfare Officer (Female) is a member.",
    duties: [
      "Carries out humanitarian visits to members and to the less privileged.",
      "Sees to the welfare of the society's members.",
      "Compiles the bio-data of the society's members.",
    ],
  },
  {
    name: "Security Committee",
    chair: "Chief MSSO",
    duties: [
      "Caters for all security affairs of the society.",
      "Organises a functional Da'wah Corps.",
      "Works hand in hand with the Welfare Officer.",
    ],
  },
  {
    name: "Business Committee",
    chair: "Chairman of Al-Hilal Ventures",
    duties: ["Oversees Al-Hilal Ventures.", "Works hand in hand with the Fund Raising Committee."],
  },
  {
    name: "Academic Committee",
    chair: "Director of Studies (DOS)",
    members: "The Assistant Director of Studies (ADOS) is a member.",
    duties: [
      "Organises tutorial classes for members, especially fresh students.",
      "Works towards academic excellence for every member.",
      "Identifies and helps members with academic problems.",
      "Manages the society's library.",
      "Organises academic seminars.",
    ],
  },
  {
    name: "Accommodation Committee",
    chair: "Accommodation Officer",
    members: "The Imams and Naqibahs of the hostels are members.",
    duties: [
      "Secures accommodation for interested members.",
      "Ensures that Islamic tenets are upheld in the society's hostels.",
      "Sees to the management and maintenance of the hostels.",
    ],
  },
  {
    name: "Editorial Committee",
    chair: "Editor-in-Chief",
    duties: [
      "Produces the society's publications, such as the Al-Fahm newsletter and the magazine.",
      "Plans the effective use of the editorial board.",
      "Monitors articles, publications and the notice boards of organisations and clubs on campus, so the image of Islam is properly protected.",
    ],
  },
  {
    name: "Asset Maintenance Committee",
    chair: "Asset Maintenance Officer (AMO)",
    duties: [
      "Monitors the society's assets and sees to the general maintenance of the mosque.",
      "With the Welfare Officer, handles the supply of water and other materials to the mosques.",
      "Reports any faulty equipment to the executives.",
    ],
  },
];

export type AdHocCommittee = { name: string; summary: string; details?: string[] };

export const adHocCommittees: AdHocCommittee[] = [
  {
    name: "Jihad Week Committee",
    summary: "Organises the Jihad Week programmes, reports to the executives periodically and is responsible to the Executive Council.",
  },
  {
    name: "Orientation Week Committee",
    summary: "Organises the Orientation Week programmes, reports to the executives and is responsible to the Executive Council.",
  },
  {
    name: "Feed a Soul Committee",
    summary:
      "Makes sure every Muslim student can fast with ease, providing Iftar and Sahur for those who stay on campus during Ramadan. Tafsir sessions hold in the evenings throughout the month.",
  },
  {
    name: "Shura Committee",
    summary:
      "A joint committee of the Ogbomoso Area Council and MSSN LAUTECH Branch, responsible for selecting and appointing new officers for the council and the branch, and for other duties the executives assign. It stays in an advisory and regulatory role throughout each tenure.",
    details: [
      "6 members from the Area Council, including the Chairman",
      "5 members from LAUTECH, including the Secretary",
      "2 unit representatives",
    ],
  },
  {
    name: "Audit Committee",
    summary:
      "Audits the financial report prepared by the Financial Secretary. It is constituted by the Executive Council, with the services of Muslim experts in the field, and presents its report at the annual conference.",
  },
  {
    name: "Hospital Visitation Committee",
    summary:
      "Headed by the chairman of the Welfare Committee. Visits hospitals such as LAUTECH Teaching Hospital, Ogbomoso and State Hospital, Arowomole, distributing Islamic materials, toiletries, beverages and other daily needs to patients, and recommends payment of medical bills for those in need.",
  },
  {
    name: "Prison-Yard Visitation Committee",
    summary:
      "Headed by the chairman of the Welfare Committee. Visits prisons, usually Ogbomoso and Oyo, donating foodstuffs, Islamic materials and other items to inmates, assisting with bail processes, and admonishing and consoling the prisoners.",
  },
  {
    name: "Convert-Revert Committee",
    summary: "Takes care of all matters relating to converts and reverts on campus and in its environs.",
  },
];
