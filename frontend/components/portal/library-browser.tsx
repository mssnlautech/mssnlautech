"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, Download01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";
import {
  LIBRARY_SHARE_PATH,
  fileKind,
  fileSize,
  libraryLevels,
  materialTypeLabel,
  materialTypes,
  semesterLabel,
  type LibraryAllowance,
  type LibraryCourse,
  type LibraryMaterial,
  type LibraryPage,
} from "@/lib/library";
import { cn } from "@/lib/utils";

type Filters = { q: string; course: string; type: string; level: string; sort: "recent" | "downloads" };
const noFilters: Filters = { q: "", course: "", type: "", level: "", sort: "recent" };

function listPath(filters: Filters, page: number): `/api/${string}` {
  const params = new URLSearchParams();
  for (const key of ["q", "course", "type", "level"] as const) if (filters[key].trim()) params.set(key, filters[key].trim());
  if (filters.sort !== "recent") params.set("sort", filters.sort);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/api/library/materials${query ? `?${query}` : ""}`;
}

const selectClass =
  "h-10 w-full appearance-none rounded-lg border border-input bg-card pr-9 pl-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function FilterSelect({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      <span className="relative">
        <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(selectClass, "text-foreground")}>
          {children}
        </select>
        <HugeiconsIcon icon={ArrowDown01Icon} size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" />
      </span>
    </label>
  );
}

/**
 * The library for signed-in members: search and filters, then a card for each approved material.
 * The first page comes from the server; filtering and "Load more" ask the backend from here.
 */
export function LibraryBrowser({
  initial,
  courses,
  initialAllowance,
  canShare,
}: {
  initial: LibraryPage;
  courses: LibraryCourse[];
  initialAllowance: LibraryAllowance | null;
  canShare: boolean;
}) {
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [search, setSearch] = useState("");
  const [materials, setMaterials] = useState<LibraryMaterial[]>(initial.materials);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [loading, setLoading] = useState<"list" | "more" | null>(null);
  const [error, setError] = useState<string>();
  const [allowance, setAllowance] = useState(initialAllowance);
  const latest = useRef(0);

  async function load(next: Filters, nextPage: number) {
    const ticket = ++latest.current;
    setLoading(nextPage === 1 ? "list" : "more");
    setError(undefined);
    const res = await apiRequest<LibraryPage>(listPath(next, nextPage));
    if (ticket !== latest.current) return; // a newer search replaced this one
    setLoading(null);
    if (!res.ok) return setError(res.error.message);
    setMaterials((current) => (nextPage === 1 ? res.data.materials : [...current, ...res.data.materials]));
    setPage(nextPage);
    setHasMore(res.data.hasMore);
  }

  function change(patch: Partial<Filters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    void load(next, 1);
  }

  const filtered = filters.q !== "" || filters.course !== "" || filters.type !== "" || filters.level !== "";

  return (
    <div className="space-y-6">
      <section aria-label="Search the library" className="rounded-xl bg-card p-4 shadow-xs ring-1 ring-foreground/10 sm:p-5">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            change({ q: search });
          }}
          className="flex gap-2"
        >
          <label htmlFor="library-search" className="sr-only">
            Search by title, course code or course title
          </label>
          <div className="relative flex-1">
            <HugeiconsIcon icon={Search01Icon} size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="library-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              maxLength={80}
              placeholder="Search: CSC 301, thermodynamics, past questions…"
              className="h-11 rounded-lg bg-card pl-10 text-base md:text-base"
            />
          </div>
          <Button type="submit" className="h-11 px-5">
            Search
          </Button>
        </form>

        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <FilterSelect label="Course" value={filters.course} onChange={(course) => change({ course })}>
            <option value="">All courses</option>
            {courses.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} · {c.title} ({c.materials})
              </option>
            ))}
          </FilterSelect>
          <FilterSelect label="Kind" value={filters.type} onChange={(type) => change({ type })}>
            <option value="">All kinds</option>
            {materialTypes.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect label="Level" value={filters.level} onChange={(level) => change({ level })}>
            <option value="">All levels</option>
            {libraryLevels.map((l) => (
              <option key={l} value={l}>
                {l} Level
              </option>
            ))}
          </FilterSelect>
          <FilterSelect label="Sort" value={filters.sort} onChange={(sort) => change({ sort: sort === "downloads" ? "downloads" : "recent" })}>
            <option value="recent">Newest first</option>
            <option value="downloads">Most downloaded</option>
          </FilterSelect>
        </div>
      </section>

      {allowance && !allowance.verified && (
        <p role="note" className="rounded-xl bg-brand-tint p-4 text-sm text-primary">
          {allowance.remaining === 0 ? (
            <>
              <strong className="font-semibold">You&apos;ve used your {allowance.limit} downloads.</strong> Files you&apos;ve already
              downloaded stay free to download again. Once an executive confirms your membership, downloads are unlimited.
            </>
          ) : (
            <>
              <strong className="font-semibold">
                {allowance.remaining} of {allowance.limit} downloads left.
              </strong>{" "}
              Once an executive confirms your membership, downloads are unlimited and you can share materials too.
            </>
          )}
        </p>
      )}

      <div aria-live="polite" aria-busy={loading === "list"}>
        {error && <p className="mb-4 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}
        {materials.length === 0 && loading !== "list" ? (
          <div className="rounded-xl border border-dashed p-8 text-center">
            <p className="font-medium text-primary">{filtered ? "Nothing matches that search yet." : "The library is empty for now."}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {canShare ? "Have notes or past questions for this course? Share them so others can study too." : "Check back soon: members are adding materials."}
            </p>
            {canShare && (
              <Link href={LIBRARY_SHARE_PATH} className={cn(buttonVariants(), "mt-4 h-10 px-4")}>
                Share a material
              </Link>
            )}
          </div>
        ) : (
          <ul className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-3", loading === "list" && "opacity-60")}>
            {materials.map((m) => (
              <MaterialCard key={m.id} material={m} onAllowance={setAllowance} />
            ))}
          </ul>
        )}
      </div>

      {hasMore && (
        <div className="flex justify-center">
          <Button variant="outline" className="h-10 px-5" disabled={loading !== null} onClick={() => void load(filters, page + 1)}>
            {loading === "more" ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}

function MaterialCard({ material: m, onAllowance }: { material: LibraryMaterial; onAllowance: (a: LibraryAllowance) => void }) {
  const [state, setState] = useState<"idle" | "busy">("idle");
  const [error, setError] = useState<string>();
  const when = [m.session, semesterLabel(m.semester)].filter(Boolean).join(" · ");

  async function download() {
    setState("busy");
    setError(undefined);
    const res = await apiRequest<{ url: string; allowance: LibraryAllowance }>(`/api/library/materials/${m.id}/download`, { method: "POST" });
    setState("idle");
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    onAllowance(res.data.allowance);
    window.location.assign(res.data.url);
  }

  return (
    <li className="flex flex-col rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
        <span className="rounded-full bg-brand-tint px-2.5 py-1 text-primary">{materialTypeLabel(m.type)}</span>
        <span className="text-muted-foreground">
          {fileKind(m.fileType)} · {fileSize(m.sizeBytes)}
        </span>
      </div>
      <h3 className="mt-3 font-heading text-lg leading-snug font-semibold text-primary">{m.title}</h3>
      <p className="mt-1 text-sm font-medium">
        {m.courseCode} <span className="font-normal text-muted-foreground">· {m.courseTitle}</span>
      </p>
      {when && <p className="mt-1 text-sm text-muted-foreground">{when}</p>}
      {m.description && <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{m.description}</p>}
      <div className="mt-auto flex items-end justify-between gap-3 pt-4">
        <p className="text-xs text-muted-foreground">
          Shared by {m.uploaderName}
          <br />
          {m.downloads} {m.downloads === 1 ? "download" : "downloads"}
        </p>
        <Button onClick={() => void download()} disabled={state === "busy"} className="h-10 px-4">
          <HugeiconsIcon icon={Download01Icon} size={16} />
          {state === "busy" ? "Preparing…" : "Download"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}
