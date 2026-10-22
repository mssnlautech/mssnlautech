import type { IconSvgElement } from "@hugeicons/react";
import { BalloonsIcon, Chair02Icon, ChefHatIcon, TentIcon } from "@hugeicons/core-free-icons";
import type { RentalCategory } from "@/lib/content/rentals";

export const rentalIcons: Record<RentalCategory["icon"], IconSvgElement> = {
  tent: TentIcon,
  chair: Chair02Icon,
  decoration: BalloonsIcon,
  cooking: ChefHatIcon,
};
