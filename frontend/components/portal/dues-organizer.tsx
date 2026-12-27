"use client";

import { useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  ArrowDown01Icon,
  CheckmarkCircle02Icon,
  Download01Icon,
  Invoice01Icon,
  Search01Icon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import { StatTile } from "@/components/portal/stat-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";
import {
  allPayments,
  csvDateTime,
  defaultPaymentFilters,
  distinct,
  duesCsv,
  duesSessionErrors,
  duesTotals,
  filterDues,
  formatNaira,
  nextSession,
  noDuesFilters,
  paymentKindLabel,
  paymentKinds,
  paymentStatusLabel,
  paymentStatuses,
  paymentsCsv,
  paymentsPath,
  type DuesFilters,
  type DuesLedger,
  type DuesSessionErrors,
  type LedgerPayment,
  type PaymentFilters,
  type PaymentsPage,
} from "@/lib/dues";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Payments per page on screen. */
const PAGE_SIZE = 50;
/** Members shown before "Show more": a session can have thousands. */
const ROWS_STEP = 200;

const selectClass =
  "h-10 w-full appearance-none rounded-lg border border-input bg-card pr-9 pl-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function FilterSelect({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      <span className="relative">
        <select value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
          {children}
        </select>
        <HugeiconsIcon icon={ArrowDown01Icon} size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" />
      </span>
    </label>
  );
}

/** Hands the browser a file made here. */
function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const today = () => csvDateTime(new Date().toISOString())!.slice(0, 10);

/**
 * The treasury's page: each session's dues by member, the payments ledger, and (super admins
 * only) setting a session's dues. The backend checks the role on every call (LEDGER_ROLES and
 * PAYMENT_ADMIN_ROLES in backend/src/routes/payments.ts).
 */
export function DuesOrganizer({
  initialDues,
  initialPayments,
  canSetDues,
}: {
  initialDues: DuesLedger;
  initialPayments: PaymentsPage;
  canSetDues: boolean;
}) {
  const [ledger, setLedger] = useState(initialDues);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const latest = useRef(0);

  async function loadSession(session: string) {
    const ticket = ++latest.current;
    setLoading(true);
    setError(undefined);
    const res = await apiRequest<DuesLedger>(`/api/admin/dues?${new URLSearchParams({ session }).toString()}`);
    if (ticket !== latest.current) return;
    setLoading(false);
    if (!res.ok) return setError(res.error.message);
    setLedger(res.data);
  }

  return (
    <div className="space-y-10">
      {canSetDues && <DuesSessionForm sessions={ledger.sessions} onSaved={loadSession} />}
      <DuesBySession ledger={ledger} loading={loading} error={error} canSetDues={canSetDues} onSession={loadSession} />
      <PaymentsLedger initial={initialPayments} />
    </div>
  );
}

function DuesSessionForm({ sessions, onSaved }: { sessions: DuesLedger["sessions"]; onSaved: (session: string) => Promise<void> }) {
  const [session, setSession] = useState("");
  const [amount, setAmount] = useState("");
  const [errors, setErrors] = useState<DuesSessionErrors>({});
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setNotice(undefined);
    const found = duesSessionErrors(session, amount);
    setErrors(found);
    if (found.session || found.amountNaira) return;

    const name = session.trim();
    const amountNaira = Number(amount.trim());
    const existing = sessions.find((s) => s.session === name);
    const changing = existing && existing.amountKobo !== amountNaira * 100;
    const question = `Change the ${name} dues from ${formatNaira(existing?.amountKobo ?? 0)} to ${formatNaira(amountNaira * 100)}?`;
    if (changing && !window.confirm(`${question} Members who haven't paid yet will owe the new amount.`)) return;

    setSaving(true);
    const res = await apiRequest<{ session: { session: string; amountKobo: number } }>("/api/admin/dues/sessions", {
      method: "POST",
      body: { session: name, amountNaira },
    });
    setSaving(false);
    if (!res.ok) {
      const fields = res.error.fieldErrors;
      if (fields?.session || fields?.amountNaira) return setErrors({ session: fields.session?.[0], amountNaira: fields.amountNaira?.[0] });
      return setError(res.error.message);
    }
    const saved = res.data.session;
    setSession("");
    setAmount("");
    const current = !sessions[0] || saved.session >= sessions[0].session;
    setNotice(
      `${existing ? `${saved.session} dues changed to` : `${saved.session} dues set at`} ${formatNaira(saved.amountKobo)}.` +
        (current ? " Members now see it on their dues page." : " A later session is still the current one."),
    );
    await onSaved(saved.session);
  }

  return (
    <section aria-labelledby="set-dues-heading" className="rounded-xl bg-brand-tint p-5">
      <h2 id="set-dues-heading" className="font-heading text-lg font-semibold text-primary">
        Set a session&apos;s dues
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        The latest session is the one members pay. Saving a session that already exists changes its amount for everyone who hasn&apos;t
        paid yet.
      </p>
      <form onSubmit={save} noValidate className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground sm:w-44">
          Session
          <Input
            value={session}
            onChange={(e) => setSession(e.target.value)}
            placeholder={nextSession(sessions[0]?.session)}
            inputMode="numeric"
            maxLength={9}
            autoComplete="off"
            aria-invalid={errors.session ? true : undefined}
            className="h-10 bg-card"
          />
          {errors.session && <span className="text-sm font-normal text-destructive">{errors.session}</span>}
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground sm:w-44">
          Amount (₦)
          <Input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="2000"
            inputMode="numeric"
            maxLength={7}
            autoComplete="off"
            aria-invalid={errors.amountNaira ? true : undefined}
            className="h-10 bg-card"
          />
          {errors.amountNaira && <span className="text-sm font-normal text-destructive">{errors.amountNaira}</span>}
        </label>
        <Button type="submit" disabled={saving} className="h-10 px-5 sm:mt-5">
          {saving ? "Saving…" : "Save dues"}
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm font-medium text-primary">
          {notice}
        </p>
      )}
    </section>
  );
}

function DuesBySession({
  ledger,
  loading,
  error,
  canSetDues,
  onSession,
}: {
  ledger: DuesLedger;
  loading: boolean;
  error?: string;
  canSetDues: boolean;
  onSession: (session: string) => Promise<void>;
}) {
  const [filters, setFilters] = useState<DuesFilters>(noDuesFilters);
  const [shown, setShown] = useState(ROWS_STEP);
  const rows = filterDues(ledger.rows, filters);
  const totals = duesTotals(rows);
  const filtered = filters.q.trim() !== "" || filters.status !== "" || filters.faculty !== "" || filters.level !== "";
  const amountKobo = ledger.sessions.find((s) => s.session === ledger.session)?.amountKobo ?? 0;
  const change = (patch: Partial<DuesFilters>) => {
    setFilters({ ...filters, ...patch });
    setShown(ROWS_STEP);
  };

  return (
    <section aria-labelledby="dues-heading">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="dues-heading" className="font-heading text-xl font-semibold text-primary">
            Dues by member
          </h2>
          <p className="text-sm text-muted-foreground">Every confirmed member, paid or not. Waived dues aren&apos;t listed.</p>
        </div>
        {ledger.session && (
          <div className="flex flex-wrap items-end gap-2">
            {ledger.sessions.length > 1 && (
              <div className="w-40">
                <FilterSelect label="Session" value={ledger.session} onChange={(s) => void onSession(s)}>
                  {ledger.sessions.map((s) => (
                    <option key={s.session} value={s.session}>
                      {s.session}
                    </option>
                  ))}
                </FilterSelect>
              </div>
            )}
            <Button
              variant="outline"
              className="h-10 px-4"
              disabled={rows.length === 0}
              onClick={() => downloadCsv(`dues-${ledger.session!.replace("/", "-")}.csv`, duesCsv(rows))}
            >
              <HugeiconsIcon icon={Download01Icon} size={16} />
              Export CSV
            </Button>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </p>
      )}

      {!ledger.session ? (
        <p className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">
          No session&apos;s dues have been set yet.{canSetDues ? " Set one above." : ""}
        </p>
      ) : (
        <div aria-busy={loading} className={cn(loading && "opacity-60")}>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              label="Members paid"
              icon={CheckmarkCircle02Icon}
              value={`${totals.paid} of ${totals.members}`}
              detail={`Dues for ${ledger.session}: ${formatNaira(amountKobo)}.`}
            />
            <StatTile
              label="Collected"
              icon={Wallet01Icon}
              value={formatNaira(totals.collectedKobo)}
              detail={filtered ? "From the members shown." : undefined}
            />
            <StatTile
              label="Still owed"
              icon={Alert02Icon}
              value={formatNaira(totals.outstandingKobo)}
              detail={`${totals.unpaid} ${totals.unpaid === 1 ? "member hasn't" : "members haven't"} paid.`}
            />
          </div>

          <div className="mt-4 rounded-xl bg-card p-4 shadow-xs ring-1 ring-foreground/10 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
              <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                Search
                <span className="relative">
                  <HugeiconsIcon icon={Search01Icon} size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" />
                  <Input
                    type="search"
                    value={filters.q}
                    onChange={(e) => change({ q: e.target.value })}
                    maxLength={80}
                    placeholder="Name or matric number"
                    className="h-10 bg-card pl-9 text-foreground"
                  />
                </span>
              </label>
              <FilterSelect label="Status" value={filters.status} onChange={(status) => change({ status: status as DuesFilters["status"] })}>
                <option value="">Paid and unpaid</option>
                <option value="paid">Paid</option>
                <option value="unpaid">Unpaid</option>
              </FilterSelect>
              <FilterSelect label="Faculty" value={filters.faculty} onChange={(faculty) => change({ faculty })}>
                <option value="">All faculties</option>
                {distinct(ledger.rows.map((r) => r.faculty)).map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </FilterSelect>
              <FilterSelect label="Level" value={filters.level} onChange={(level) => change({ level })}>
                <option value="">All levels</option>
                {distinct(ledger.rows.map((r) => r.level)).map((l) => (
                  <option key={l} value={l}>
                    {l} Level
                  </option>
                ))}
              </FilterSelect>
            </div>
            {filtered && (
              <p className="mt-3 text-sm text-muted-foreground">
                Showing {rows.length} of {ledger.rows.length} members.{" "}
                <button type="button" className="font-medium text-primary hover:underline" onClick={() => change(noDuesFilters)}>
                  Clear filters
                </button>
              </p>
            )}
          </div>

          {rows.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">
              {ledger.rows.length === 0 ? "No confirmed members yet." : "No members match these filters."}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
              <table className="w-full min-w-180 text-left text-sm">
                <thead className="bg-brand-tint text-muted-foreground">
                  <tr>
                    {["Name", "Matric number", "Level", "Faculty and department", "Status", "Amount", "Paid on"].map((h) => (
                      <th key={h} scope="col" className={cn("px-4 py-3 font-medium whitespace-nowrap", h === "Amount" && "text-right")}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, shown).map((r) => (
                    <tr key={r.matricNumber} className="border-t">
                      <td className="px-4 py-3 font-medium">{r.fullName}</td>
                      <td className="px-4 py-3 font-mono">{r.matricNumber}</td>
                      <td className="px-4 py-3">{r.level}</td>
                      <td className="px-4 py-3">
                        {r.faculty}
                        <span className="block text-xs text-muted-foreground">{r.department}</span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={r.status === "paid" ? "good" : "warning"}>{r.status === "paid" ? "Paid" : "Unpaid"}</StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">{formatNaira(r.amountKobo)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{r.paidAt ? formatDate(r.paidAt) : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > shown && (
            <div className="mt-4 flex justify-center">
              <Button variant="outline" className="h-10 px-5" onClick={() => setShown(shown + ROWS_STEP)}>
                Show more ({rows.length - shown} left)
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function StatusBadge({ tone, children }: { tone: "good" | "warning" | "neutral"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        tone === "good" ? "bg-brand-tint text-primary" : tone === "warning" ? "bg-amber-100 text-amber-900" : "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

/** What the total means, for each status filter. */
const TOTAL_DETAIL: Record<PaymentFilters["status"], string> = {
  succeeded: "Money received.",
  pending: "Not received yet.",
  failed: "Never received.",
  abandoned: "Never received.",
  refunded: "Paid back to the payers.",
  "": "Includes payments that didn't go through.",
};

const paymentTone = (status: LedgerPayment["status"]) => (status === "succeeded" ? "good" : status === "pending" ? "warning" : "neutral");

function PaymentsLedger({ initial }: { initial: PaymentsPage }) {
  const [filters, setFilters] = useState<PaymentFilters>(defaultPaymentFilters);
  const [page, setPage] = useState(initial);
  const [loading, setLoading] = useState<"list" | "more" | "csv" | null>(null);
  const [error, setError] = useState<string>();
  const latest = useRef(0);

  async function load(next: PaymentFilters, offset: number) {
    const ticket = ++latest.current;
    setLoading(offset === 0 ? "list" : "more");
    setError(undefined);
    const res = await apiRequest<PaymentsPage>(paymentsPath(next, offset, PAGE_SIZE));
    if (ticket !== latest.current) return; // newer filters replaced these
    setLoading(null);
    if (!res.ok) return setError(res.error.fieldErrors ? "Those dates aren't valid." : res.error.message);
    setPage((current) => (offset === 0 ? res.data : { ...res.data, payments: [...current.payments, ...res.data.payments] }));
  }

  function change(patch: Partial<PaymentFilters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    void load(next, 0);
  }

  async function exportCsv() {
    setLoading("csv");
    setError(undefined);
    const result = await allPayments(filters, async (path) => {
      const res = await apiRequest<PaymentsPage>(path);
      return res.ok ? res.data : { error: res.error.message };
    });
    setLoading(null);
    if ("error" in result) return setError(result.error);
    downloadCsv(`payments-${today()}.csv`, paymentsCsv(result));
  }

  const hasMore = page.payments.length < page.count;

  return (
    <section aria-labelledby="payments-heading">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="payments-heading" className="font-heading text-xl font-semibold text-primary">
            Payments
          </h2>
          <p className="text-sm text-muted-foreground">Every payment made on the website, newest first: dues, Sadaqah and donations.</p>
        </div>
        <Button variant="outline" className="h-10 px-4" disabled={loading !== null || page.count === 0} onClick={() => void exportCsv()}>
          <HugeiconsIcon icon={Download01Icon} size={16} />
          {loading === "csv" ? "Preparing…" : "Export CSV"}
        </Button>
      </div>

      <div className="rounded-xl bg-card p-4 shadow-xs ring-1 ring-foreground/10 sm:p-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <FilterSelect label="Status" value={filters.status} onChange={(status) => change({ status: status as PaymentFilters["status"] })}>
            <option value="">Any status</option>
            {paymentStatuses.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect label="Kind" value={filters.kind} onChange={(kind) => change({ kind: kind as PaymentFilters["kind"] })}>
            <option value="">Every kind</option>
            {paymentKinds.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </FilterSelect>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Started from
            <Input
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(e) => change({ from: e.target.value })}
              className="h-10 bg-card text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Up to
            <Input
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(e) => change({ to: e.target.value })}
              className="h-10 bg-card text-foreground"
            />
          </label>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <div aria-busy={loading === "list"} className={cn("mt-4", loading === "list" && "opacity-60")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <StatTile
            label="Payments"
            icon={Invoice01Icon}
            value={page.count.toLocaleString("en-NG")}
            detail={filters.status ? `${paymentStatusLabel(filters.status)} only.` : "Of every status."}
          />
          <StatTile label="Total" icon={Wallet01Icon} value={formatNaira(page.totalKobo)} detail={TOTAL_DETAIL[filters.status]} />
        </div>

        {page.payments.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">No payments match these filters.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
            <table className="w-full min-w-200 text-left text-sm">
              <thead className="bg-brand-tint text-muted-foreground">
                <tr>
                  {["Date", "Member", "For", "Reference", "Status", "Amount"].map((h) => (
                    <th key={h} scope="col" className={cn("px-4 py-3 font-medium whitespace-nowrap", h === "Amount" && "text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.payments.map((p) => (
                  <tr key={p.reference} className="border-t">
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(p.paidAt ?? p.createdAt)}</td>
                    <td className="px-4 py-3">
                      {p.member ? (
                        <>
                          <span className="font-medium">{p.member.fullName}</span>
                          <span className="block font-mono text-xs text-muted-foreground">{p.member.matricNumber}</span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Deleted account</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {p.description}
                      {p.description !== paymentKindLabel(p.kind) && p.kind !== "dues" && (
                        <span className="block text-xs text-muted-foreground">{paymentKindLabel(p.kind)}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {p.reference}
                      {p.receiptReference && <span className="block text-muted-foreground">Receipt {p.receiptReference}</span>}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={paymentTone(p.status)}>{paymentStatusLabel(p.status)}</StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{formatNaira(p.amountKobo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {hasMore && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" className="h-10 px-5" disabled={loading !== null} onClick={() => void load(filters, page.payments.length)}>
            {loading === "more" ? "Loading…" : `Load more (${page.count - page.payments.length} left)`}
          </Button>
        </div>
      )}
    </section>
  );
}
