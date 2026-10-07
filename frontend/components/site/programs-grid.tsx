import type { IconSvgElement } from "@hugeicons/react";
import { Calendar03Icon, Moon02Icon, Mortarboard01Icon } from "@hugeicons/core-free-icons";
import { ContentCard } from "@/components/site/content-card";
import { programs, type ProgramGroup } from "@/lib/content/home";

const programIcons: Record<ProgramGroup["icon"], IconSvgElement> = {
  weekly: Calendar03Icon,
  semester: Mortarboard01Icon,
  annual: Moon02Icon,
};

export function ProgramsGrid() {
  return (
    <div className="grid gap-5 md:grid-cols-3">
      {programs.map((group) => (
        <ContentCard key={group.cadence} media={{ kind: "icon", icon: programIcons[group.icon] }} title={group.cadence}>
          <ul className="space-y-2 text-sm">
            {group.items.map((item) => (
              <li key={item} className="flex gap-2">
                <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-green" />
                {item}
              </li>
            ))}
          </ul>
        </ContentCard>
      ))}
    </div>
  );
}
