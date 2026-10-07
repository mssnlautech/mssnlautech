import type { IconSvgElement } from "@hugeicons/react";
import {
  ComputerIcon,
  HalalIcon,
  HandHelpingIcon,
  Megaphone01Icon,
  Mic01Icon,
  Mortarboard01Icon,
  PenTool01Icon,
  Quran01Icon,
  WomanIcon,
} from "@hugeicons/core-free-icons";
import type { Directorate } from "@/lib/content/directorates";

export const directorateIcons: Record<Directorate["icon"], IconSvgElement> = {
  dawah: Mic01Icon,
  academics: Mortarboard01Icon,
  madrasah: Quran01Icon,
  sisters: WomanIcon,
  welfare: HandHelpingIcon,
  halal: HalalIcon,
  pr: Megaphone01Icon,
  editorial: PenTool01Icon,
  ict: ComputerIcon,
};
