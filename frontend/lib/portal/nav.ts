import type { IconSvgElement } from "@hugeicons/react";
import {
  AiBrain01Icon,
  BedBunkIcon,
  BubbleChatIcon,
  Calculator01Icon,
  ChampionIcon,
  FireIcon,
  HealthIcon,
  Home01Icon,
  LibraryIcon,
  Mosque01Icon,
  TaskDone01Icon,
  Ticket01Icon,
  UserCircleIcon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";

export type PortalNavItem = {
  slug: string; // "" for the dashboard home
  label: string;
  shortLabel?: string; // for the mobile bottom bar
  icon: IconSvgElement;
};

const href = (slug: string) => (slug ? `/portal/${slug}` : "/portal");
export const portalHref = href;

/** Sections available now. */
export const portalNav: PortalNavItem[] = [
  { slug: "", label: "Dashboard", shortLabel: "Home", icon: Home01Icon },
  {
    slug: "cbt",
    label: "CBT tests",
    shortLabel: "CBT",
    icon: TaskDone01Icon,
  },
  {
    slug: "tickets",
    label: "Events & tickets",
    shortLabel: "Tickets",
    icon: Ticket01Icon,
  },
  {
    slug: "dues",
    label: "Dues & payments",
    shortLabel: "Dues",
    icon: Wallet01Icon,
  },
  {
    slug: "library",
    label: "Library",
    icon: LibraryIcon,
  },
  {
    slug: "hostel",
    label: "Hostel",
    icon: BedBunkIcon,
  },
  {
    slug: "emergency",
    label: "Emergency help",
    icon: HealthIcon,
  },
  {
    slug: "counseling",
    label: "Counseling",
    icon: BubbleChatIcon,
  },
  {
    slug: "gpa",
    label: "GPA planner",
    icon: Calculator01Icon,
  },
  {
    slug: "profile",
    label: "Profile",
    shortLabel: "Profile",
    icon: UserCircleIcon,
  },
];

/** Upcoming features, listed so members know what's coming. */
export const comingSoonNav = [
  { label: "AI study tools", icon: AiBrain01Icon },
  { label: "Daily Dribbles", icon: FireIcon },
  { label: "Leaderboard", icon: ChampionIcon },
  { label: "Mutaba'ah tracker", icon: Mosque01Icon },
];

/** Items in the mobile bottom bar (max five). */
export const mobileNav = portalNav.filter((i) => i.shortLabel);
