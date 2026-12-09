"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";

type MemberResult = {
  fullName: string;
  email: string;
  matricNumber: string;
  verificationStatus: "verified" | "unverified";
  roles: string[];
};

type MemberSearchResponse = {
  members: MemberResult[];
  count: number;
};

export function DawrahOrganizerAccess() {
  const [query, setQuery] = useState("");
  const [members, setMembers] = useState<MemberResult[]>();
  const [matchCount, setMatchCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busyMatric, setBusyMatric] = useState<string>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    if (!term) {
      setError("Enter a name, email address, or matric number to search.");
      setMembers(undefined);
      setMatchCount(0);
      return;
    }

    setLoading(true);
    setError(undefined);
    setNotice(undefined);
    const params = new URLSearchParams({ q: term, status: "all", limit: "50" });
    const result = await apiRequest<MemberSearchResponse>(`/api/admin/members?${params.toString()}`);
    setLoading(false);
    if (!result.ok) {
      setMembers(undefined);
      setMatchCount(0);
      setError(result.error.message);
      return;
    }
    setMembers(result.data.members);
    setMatchCount(result.data.count);
    if (result.data.members.length === 0) setNotice("No matching account found. Ask an administrator to help set up an account before granting access.");
  }

  async function changeAccess(member: MemberResult, grant: boolean) {
    setBusyMatric(member.matricNumber);
    setError(undefined);
    setNotice(undefined);
    const path = `/api/admin/members/${encodeURIComponent(member.matricNumber)}/roles/dawrah_organizer` as const;
    const result = await apiRequest(path, { method: grant ? "PUT" : "DELETE" });
    setBusyMatric(undefined);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }

    setMembers((current) =>
      current?.map((row) =>
        row.matricNumber !== member.matricNumber
          ? row
          : { ...row, roles: grant ? [...new Set([...row.roles, "dawrah_organizer"])] : row.roles.filter((role) => role !== "dawrah_organizer") },
      ),
    );
    setNotice(grant ? `Dawrah organizer access granted to ${member.fullName}.` : `Dawrah organizer access removed from ${member.fullName}.`);
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl bg-brand-tint p-5">
        <h2 className="font-heading text-lg font-semibold text-primary">Find an existing member account</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Search by name, email, or matric number. Granting access adds only the Dawrah Organizer role, not general admin access.
        </p>
        <form onSubmit={search} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, email, or matric number"
            aria-label="Search members by name, email, or matric number"
            autoComplete="off"
          />
          <Button type="submit" disabled={loading} className="sm:shrink-0">
            {loading ? "Searching…" : "Search members"}
          </Button>
        </form>
      </section>

      {error && <p role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-brand-tint p-4 text-sm text-primary">{notice}</p>}

      {members && members.length > 0 && (
        <section aria-labelledby="dawrah-member-results">
          <h2 id="dawrah-member-results" className="mb-3 font-heading text-lg font-semibold text-primary">
            Search results ({members.length}{matchCount > members.length ? ` of ${matchCount}` : ""})
          </h2>
          {matchCount > members.length && (
            <p className="mb-3 text-sm text-muted-foreground">Showing the first 50 results. Refine your search to find a specific person.</p>
          )}
          <ul className="divide-y divide-foreground/10 rounded-xl bg-card ring-1 ring-foreground/10">
            {members.map((member) => {
              const hasAccess = member.roles.includes("dawrah_organizer");
              const busy = busyMatric === member.matricNumber;
              return (
                <li key={member.matricNumber} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-primary">{member.fullName}</p>
                    <p className="break-all text-sm text-muted-foreground">{member.email}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Matric: {member.matricNumber} · Membership: {member.verificationStatus}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span
                      className={
                        hasAccess
                          ? "rounded-full bg-brand-green/15 px-3 py-1 text-xs font-semibold text-brand-green"
                          : "rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground"
                      }
                    >
                      {hasAccess ? "Organizer access on" : "No organizer access"}
                    </span>
                    <Button
                      type="button"
                      variant={hasAccess ? "outline" : "default"}
                      size="sm"
                      disabled={busy || busyMatric !== undefined}
                      onClick={() => void changeAccess(member, !hasAccess)}
                    >
                      {busy ? "Saving…" : hasAccess ? "Remove access" : "Grant access"}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
