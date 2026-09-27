import type { IconSvgElement } from "@hugeicons/react";
import {
  ComputerIcon,
  HandHelpingIcon,
  Megaphone01Icon,
  Mic01Icon,
  PenTool01Icon,
  WomanIcon,
} from "@hugeicons/core-free-icons";
import type { Directorate } from "@/lib/content/directorates";

export const directorateIcons: Record<Directorate["icon"], IconSvgElement> = {
  dawah: Mic01Icon,
  sisters: WomanIcon,
  welfare: HandHelpingIcon,
  pr: Megaphone01Icon,
  editorial: PenTool01Icon,
  ict: ComputerIcon,
};
