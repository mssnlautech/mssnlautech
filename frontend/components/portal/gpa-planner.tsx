"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Delete02Icon, RefreshIcon, ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import { GpaMeter } from "@/components/portal/gpa-meter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { classification, formatGpa, grades, planSemester, type Grade, type PlannedCourse } from "@/lib/portal/gpa";
import { setGpaHidden, useGpaHidden } from "@/lib/portal/use-gpa-hidden";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "mssn:gpa-planner:v1";

type PlannerState = { previousCgpa: string; previousUnits: string; target: string; courses: PlannedCourse[] };

// Not crypto.randomUUID(): it's unavailable on plain-http origins (e.g. testing on a phone over the LAN).
const newCourse = (): PlannedCourse => ({ id: Math.random().toString(36).slice(2), code: "", units: 3, grade: "" });

function load(defaults: PlannerState): PlannerState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return { ...defaults, ...JSON.parse(saved) };
  } catch {
    // Storage unavailable (private mode, blocked): fall back to defaults.
  }
  return defaults;
}

// True only in the browser after hydration, so saved data never causes a mismatch.
const useIsClient = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

export function GpaPlanner(props: { previousCgpa: number; previousUnits: number; target: number }) {
  const isClient = useIsClient();
  if (!isClient) return <div className="h-96 animate-pulse rounded-xl bg-card ring-1 ring-foreground/10" />;
  return <Planner {...props} />;
}

function Planner({ previousCgpa, previousUnits, target }: { previousCgpa: number; previousUnits: number; target: number }) {
  const hidden = useGpaHidden();
  const defaults: PlannerState = {
    previousCgpa: String(previousCgpa),
    previousUnits: String(previousUnits),
    target: formatGpa(target),
    courses: [newCourse(), newCourse(), newCourse()],
  };
  const [state, setState] = useState<PlannerState>(() => load(defaults));

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore: the planner still works without saving.
    }
  }, [state]);

  const num = (v: string, max: number) => Math.min(max, Math.max(0, Number(v) || 0));
  const plan = planSemester({
    previousCgpa: num(state.previousCgpa, 5),
    previousUnits: num(state.previousUnits, 400),
    target: num(state.target, 5),
    courses: state.courses,
  });

  const updateCourse = (id: string, patch: Partial<PlannedCourse>) =>
    setState((s) => ({ ...s, courses: s.courses.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));

  const targetNum = num(state.target, 5);
  let targetMessage: string | null = null;
  if (plan.requiredGpa !== null) {
    if (plan.requiredGpa <= 0) targetMessage = "You'll stay at or above your target whatever you score this semester.";
    else if (plan.requiredGpa > 5)
      targetMessage = `Your target of ${formatGpa(targetNum)} isn't reachable this semester with ${plan.plannedUnits} units. Aim for straight As and keep going next semester.`;
    else targetMessage = `To reach ${formatGpa(targetNum)}, you need a semester GPA of at least ${formatGpa(plan.requiredGpa)} across ${plan.plannedUnits} units.`;
  }

  const selectClass =
    "h-10 w-full rounded-lg border border-input bg-card px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

  return (
    <div className="relative">
      {hidden && <HiddenOverlay />}
      <div inert={hidden} aria-hidden={hidden || undefined} className={cn("grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]", hidden && "pointer-events-none blur-md select-none")}>
        <div className="space-y-6">
          <section aria-labelledby="so-far" className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
            <h2 id="so-far" className="font-heading text-lg font-semibold text-primary">
              So far
            </h2>
            <div className="mt-4 grid grid-cols-3 gap-3">
              {(
                [
                  ["previousCgpa", "Current CGPA", "0.01", 5],
                  ["previousUnits", "Units completed", "1", 400],
                  ["target", "Target CGPA", "0.01", 5],
                ] as const
              ).map(([key, label, step, max]) => (
                <label key={key} className="text-sm font-medium">
                  {label}
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={max}
                    step={step}
                    value={state[key]}
                    onChange={(e) => setState((s) => ({ ...s, [key]: e.target.value }))}
                    className="mt-1.5 h-10 bg-card px-2 text-base md:text-base"
                  />
                </label>
              ))}
            </div>
          </section>
  
          <section aria-labelledby="this-semester" className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 id="this-semester" className="font-heading text-lg font-semibold text-primary">
                This semester
              </h2>
              <button
                type="button"
                onClick={() => setState(defaults)}
                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"
              >
                <HugeiconsIcon icon={RefreshIcon} size={16} />
                Reset
              </button>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">Add your courses and the grade you expect in each.</p>
  
            <div className="mt-4 grid grid-cols-[minmax(0,1fr)_72px_72px_40px] gap-2 text-xs font-medium text-muted-foreground">
              <span>Course</span>
              <span>Units</span>
              <span>Grade</span>
              <span className="sr-only">Remove</span>
            </div>
            <ul className="mt-2 space-y-2">
              {state.courses.map((c, i) => (
                <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_72px_72px_40px] items-center gap-2">
                  <Input
                    aria-label={`Course ${i + 1} code`}
                    placeholder="e.g. CSE201"
                    value={c.code}
                    onChange={(e) => updateCourse(c.id, { code: e.target.value.toUpperCase() })}
                    className="h-10 bg-card px-2 text-base md:text-base"
                  />
                  <select
                    aria-label={`Course ${i + 1} units`}
                    value={c.units}
                    onChange={(e) => updateCourse(c.id, { units: Number(e.target.value) })}
                    className={selectClass}
                  >
                    {[1, 2, 3, 4, 5, 6].map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`Course ${i + 1} expected grade`}
                    value={c.grade}
                    onChange={(e) => updateCourse(c.id, { grade: e.target.value as Grade | "" })}
                    className={cn(selectClass, c.grade === "" && "text-muted-foreground")}
                  >
                    <option value="">–</option>
                    {grades.map((g) => (
                      <option key={g.grade} value={g.grade}>
                        {g.grade}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setState((s) => ({ ...s, courses: s.courses.filter((x) => x.id !== c.id) }))}
                    disabled={state.courses.length === 1}
                    aria-label={`Remove course ${i + 1}`}
                    className="grid size-10 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-30"
                  >
                    <HugeiconsIcon icon={Delete02Icon} size={18} />
                  </button>
                </li>
              ))}
            </ul>
            <Button
              variant="outline"
              size="lg"
              onClick={() => setState((s) => ({ ...s, courses: [...s.courses, newCourse()] }))}
              className="mt-4 h-10 px-4"
            >
              <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" />
              Add course
            </Button>
  
            <details className="mt-6 text-sm">
              <summary className="cursor-pointer font-medium text-primary">Grade points</summary>
              <table className="mt-3 w-full max-w-xs text-left">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-1 font-medium">Grade</th>
                    <th scope="col" className="py-1 font-medium">Score</th>
                    <th scope="col" className="py-1 text-right font-medium">Points</th>
                  </tr>
                </thead>
                <tbody>
                  {grades.map((g) => (
                    <tr key={g.grade} className="border-t border-border">
                      <td className="py-1.5 font-medium">{g.grade}</td>
                      <td className="py-1.5 text-muted-foreground">{g.range}</td>
                      <td className="py-1.5 text-right tabular-nums">{g.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>
        </div>
  
        <aside className="space-y-4 lg:sticky lg:top-22 lg:self-start">
          <section aria-labelledby="projection" className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
            <h2 id="projection" className="font-heading text-lg font-semibold text-primary">
              Projection
            </h2>
            {plan.newCgpa !== null && plan.semesterGpa !== null ? (
              <div className="mt-4 space-y-5">
                <div>
                  <p className="text-sm text-muted-foreground">Semester GPA</p>
                  <p className="font-heading text-2xl font-semibold text-primary">{formatGpa(plan.semesterGpa)}</p>
                  <p className="text-xs text-muted-foreground">{plan.semUnits} graded units</p>
                </div>
                <GpaMeter
                  gpa={{ cgpa: plan.newCgpa, target: targetNum, scale: 5, unitsCompleted: num(state.previousUnits, 400) + plan.semUnits }}
                />
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                Pick an expected grade for at least one course to see your semester GPA and new CGPA ({classification(num(state.previousCgpa, 5))} so far).
              </p>
            )}
          </section>
          {targetMessage && <p className="rounded-xl bg-brand-deep p-5 text-sm leading-relaxed text-white">{targetMessage}</p>}
          <p className="px-1 text-xs text-muted-foreground">Saved on this device only.</p>
        </aside>
      </div>
    </div>
  );
}

/** Shown over the blurred planner while the GPA is hidden with the eye toggle. */
function HiddenOverlay() {
  return (
    <div className="absolute inset-x-0 top-16 z-10 flex justify-center px-4">
      <div className="w-full max-w-sm rounded-xl bg-card p-6 text-center shadow-lg ring-1 ring-foreground/10">
        <span aria-hidden className="mx-auto grid size-12 place-items-center rounded-full bg-brand-tint text-primary">
          <HugeiconsIcon icon={ViewOffSlashIcon} size={24} />
        </span>
        <p className="mt-4 font-heading text-lg font-semibold text-primary">Your GPA is hidden</p>
        <p className="mt-1 text-sm text-muted-foreground">Show it to use the planner.</p>
        <Button size="lg" onClick={() => setGpaHidden(false)} className="mt-5 h-11 px-6 text-base">
          <HugeiconsIcon icon={ViewIcon} data-icon="inline-start" />
          Show GPA
        </Button>
      </div>
    </div>
  );
}
