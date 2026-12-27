"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";
import { formatDate } from "@/lib/format";
import { memberListPath, type AdminMember, type MemberFilter, type MemberList, type VerificationStatus } from "@/lib/members";
import { cn } from "@/lib/utils";

const FILTERS: { key: MemberFilter; label: string }[] = [
  { key: "unverified", label: "Waiting" },
  { key: "verified", label: "Verified" },
  { key: "all", label: "Everyone" },
];

/**
 * The verification queue: find a member, check their details against the school's records, then
 * mark them verified (or not). The backend checks the role on every call (VERIFIER_ROLES in
 * backend/src/routes/admin.ts) and audits each change.
 */
export function MemberVerification({ initial }: { initial: MemberList }) {
  const [filter, setFilter] = useState<MemberFilter>("unverified");
  const [query, setQuery] = useState("");
  /** The search the list shows, which may differ from what is typed. */
  const [search, setSearch] = useState("");
  const [members, setMembers] = useState(initial.members);
  const [count, setCount] = useState(initial.count);
  const [openMatric, setOpenMatric] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const latest = useRef(0);

  // Members changed here may have left the filter on the server, so "Load more" counts only
  // the rows that still match it.
  const matching = filter === "all" ? members.length : members.filter((m) => m.verificationStatus === filter).length;
  const hasMore = matching < count;

  async function load(nextFilter: MemberFilter, nextSearch: string, more = false) {
    const ticket = ++latest.current;
    setLoading(true);
    setError(undefined);
    const res = await apiRequest<MemberList>(memberListPath(nextFilter, nextSearch, more ? matching : 0));
    if (ticket !== latest.current) return;
    setLoading(false);
    if (!res.ok) return setError(res.error.message);
    setMembers((current) => {
      if (!more) return res.data.members;
      const seen = new Set(current.map((m) => m.matricNumber));
      return [...current, ...res.data.members.filter((m) => !seen.has(m.matricNumber))];
    });
    setCount(res.data.count);
    setSearch(nextSearch);
    if (!more) setOpenMatric(undefined);
  }

  function changed(matric: string, status: VerificationStatus) {
    setMembers((list) => list.map((m) => (m.matricNumber === matric ? { ...m, verificationStatus: status } : m)));
    if (filter !== "all") setCount((c) => Math.max(0, c + (status === filter ? 1 : -1)));
  }

  const empty = search
    ? `No members match “${search}”.`
    : filter === "unverified"
      ? "Nobody is waiting for verification."
      : "No members here yet.";

  return (
    <div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void load(filter, query.trim());
        }}
        className="mb-5 flex flex-col gap-3 sm:flex-row"
      >
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={80}
          placeholder="Matric number, name or email"
          aria-label="Search members by matric number, name or email"
          autoComplete="off"
          className="h-10 bg-card"
        />
        <Button type="submit" disabled={loading} className="h-10 px-4 sm:shrink-0">
          {loading ? "Searching…" : "Search"}
        </Button>
      </form>

      <div role="tablist" aria-label="Members by status" className="mb-5 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            role="tab"
            aria-selected={filter === f.key}
            onClick={() => {
              setFilter(f.key);
              void load(f.key, search);
            }}
            className={cn(
              "h-10 rounded-full px-4 text-sm font-medium ring-1 ring-foreground/10 transition-colors",
              filter === f.key ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-brand-tint",
            )}
          >
            {f.label}
            {filter === f.key && <span className="ml-1 opacity-75">{count}</span>}
          </button>
        ))}
        {search && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              void load(filter, "");
            }}
            className="ml-1 text-sm font-medium text-primary hover:underline"
          >
            Clear search
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <div role="tabpanel" aria-busy={loading}>
        {members.length === 0 && !loading ? (
          <p className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">{empty}</p>
        ) : (
          <ul className={cn("divide-y divide-foreground/10 rounded-xl bg-card ring-1 ring-foreground/10", loading && "opacity-60")}>
            {members.map((m) => (
              <MemberRow
                key={m.matricNumber}
                member={m}
                open={openMatric === m.matricNumber}
                onToggle={() => setOpenMatric((current) => (current === m.matricNumber ? undefined : m.matricNumber))}
                onChanged={changed}
              />
            ))}
          </ul>
        )}
      </div>

      {hasMore && (
        <div className="mt-6 flex justify-center">
          <Button variant="outline" className="h-10 px-5" disabled={loading} onClick={() => void load(filter, search, true)}>
            {loading ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: VerificationStatus }) {
  return (
    <span
      className={
        status === "verified"
          ? "rounded-full bg-brand-green/15 px-3 py-1 text-xs font-semibold text-brand-green"
          : "rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground"
      }
    >
      {status === "verified" ? "Verified" : "Not verified"}
    </span>
  );
}

function MemberRow({
  member: m,
  open,
  onToggle,
  onChanged,
}: {
  member: AdminMember;
  open: boolean;
  onToggle: () => void;
  onChanged: (matric: string, status: VerificationStatus) => void;
}) {
  const panelId = useId();
  return (
    <li className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="truncate font-medium text-primary">{m.fullName}</p>
          <p className="text-sm text-muted-foreground">
            {m.matricNumber} · {m.department} · {m.level} Level
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Joined {formatDate(m.registeredAt)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <StatusBadge status={m.verificationStatus} />
          <Button type="button" variant="outline" className="h-9 px-3" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
            {open ? "Hide details" : "Check details"}
          </Button>
        </div>
      </div>
      {open && (
        <div id={panelId}>
          <MemberDetails matric={m.matricNumber} onChanged={onChanged} />
        </div>
      )}
    </li>
  );
}

/** The member as the backend has them now (GET /api/admin/members/:matric), and the verify buttons. */
function MemberDetails({ matric, onChanged }: { matric: string; onChanged: (matric: string, status: VerificationStatus) => void }) {
  const [member, setMember] = useState<AdminMember>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<{ member: AdminMember }>(`/api/admin/members/${encodeURIComponent(matric)}`, { signal: controller.signal }).then((res) => {
      if (controller.signal.aborted) return;
      setLoading(false);
      if (!res.ok) return setError(res.error.message);
      setMember(res.data.member);
    });
    return () => controller.abort();
  }, [matric]);

  async function setStatus(status: VerificationStatus) {
    if (!member) return;
    if (
      status === "unverified" &&
      !window.confirm(`Mark ${member.fullName} as not verified? Their dues, tests, hostel requests and library uploads lock again.`)
    )
      return;
    setSaving(true);
    setError(undefined);
    setNotice(undefined);
    const res = await apiRequest(`/api/admin/members/${encodeURIComponent(matric)}/verification`, { method: "PUT", body: { status } });
    setSaving(false);
    if (!res.ok) return setError(res.error.message);
    setMember({ ...member, verificationStatus: status });
    onChanged(matric, status);
    setNotice(status === "verified" ? `${member.fullName} is verified.` : `${member.fullName} is no longer verified.`);
  }

  if (loading) return <p className="mt-4 rounded-lg bg-muted p-4 text-sm text-muted-foreground">Loading details…</p>;
  if (!member) {
    return (
      <p role="alert" className="mt-4 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
        {error}
      </p>
    );
  }

  const rows: [string, string][] = [
    ["Full name", member.fullName],
    ["Matric number", member.matricNumber],
    ["Faculty", member.faculty],
    ["Department", member.department],
    ["Level", `${member.level} Level`],
    ["Gender", member.gender === "female" ? "Female" : "Male"],
    ["Email", member.email],
    ["Joined", formatDate(member.registeredAt)],
  ];
  const verified = member.verificationStatus === "verified";

  return (
    <div className="mt-4 rounded-lg bg-muted p-4">
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="break-all font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant={verified ? "outline" : "default"}
          className="h-10 px-4"
          disabled={saving}
          onClick={() => void setStatus(verified ? "unverified" : "verified")}
        >
          {saving ? "Saving…" : verified ? "Mark as not verified" : "Mark verified"}
        </Button>
        {!verified && <p className="text-xs text-muted-foreground">Only once these match the school&apos;s records.</p>}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm text-primary">
          {notice}
        </p>
      )}
    </div>
  );
}
