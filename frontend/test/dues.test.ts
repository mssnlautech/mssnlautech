import { describe, expect, it } from "vitest";
import {
  PAYMENTS_PAGE_MAX,
  allPayments,
  csvCell,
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
  paymentsCsv,
  paymentsPath,
  type DuesRow,
  type LedgerPayment,
  type PaymentsPage,
} from "@/lib/dues";

const row = (patch: Partial<DuesRow>): DuesRow => ({
  matricNumber: "2022000101",
  fullName: "Aisha Bello",
  level: "300",
  faculty: "Engineering and Technology",
  department: "Computer Engineering",
  status: "unpaid",
  amountKobo: 200_000,
  paidAt: null,
  ...patch,
});

const rows = [
  row({ status: "paid", paidAt: "2026-12-01T09:30:00.000Z" }),
  row({ matricNumber: "2021000303", fullName: "Abdulrahman Okunola", level: "400", faculty: "Pure and Applied Sciences", status: "paid", paidAt: "2026-11-02T10:00:00.000Z" }),
  row({ matricNumber: "2023000505", fullName: "Ibrahim Lawal", level: "200" }),
  row({ matricNumber: "2025000606", fullName: "Khadijah Salami", level: "100", faculty: "Computing and Informatics", amountKobo: 150_050 }),
];

const payment = (patch: Partial<LedgerPayment>): LedgerPayment => ({
  reference: "MSSN-0123456789ABCDEF0123",
  receiptReference: "RCP-2026-1A2B3C4D",
  kind: "dues",
  description: "Annual dues 2026/2027",
  amountKobo: 200_000,
  status: "succeeded",
  paidAt: "2026-12-27T13:05:00.000Z",
  createdAt: "2026-12-27T13:01:00.000Z",
  member: { fullName: "Aisha Bello", matricNumber: "2022000101" },
  ...patch,
});

describe("formatNaira", () => {
  it("shows kobo as naira, with kobo only when there are some", () => {
    expect(formatNaira(200_000)).toBe("₦2,000");
    expect(formatNaira(100_000_000)).toBe("₦1,000,000");
    expect(formatNaira(150_050)).toBe("₦1,500.50");
    expect(formatNaira(0)).toBe("₦0");
  });
});

describe("dues by member", () => {
  it("totals what has been paid and what is still owed", () => {
    expect(duesTotals(rows)).toEqual({ members: 4, paid: 2, unpaid: 2, collectedKobo: 400_000, outstandingKobo: 350_050 });
    expect(duesTotals([])).toEqual({ members: 0, paid: 0, unpaid: 0, collectedKobo: 0, outstandingKobo: 0 });
  });

  it("filters by status, faculty and level, and searches names and matric numbers", () => {
    const names = (filters: Partial<typeof noDuesFilters>) => filterDues(rows, { ...noDuesFilters, ...filters }).map((r) => r.fullName);
    expect(names({})).toHaveLength(4);
    expect(names({ status: "unpaid" })).toEqual(["Ibrahim Lawal", "Khadijah Salami"]);
    expect(names({ faculty: "Engineering and Technology", status: "paid" })).toEqual(["Aisha Bello"]);
    expect(names({ level: "100" })).toEqual(["Khadijah Salami"]);
    expect(names({ q: "  lawal " })).toEqual(["Ibrahim Lawal"]);
    expect(names({ q: "2021" })).toEqual(["Abdulrahman Okunola"]);
    // Matric numbers match from the start, so a few digits don't match the middle of every number.
    expect(names({ q: "0003" })).toEqual([]);
    expect(names({ q: "nobody" })).toEqual([]);
  });

  it("lists each faculty or level once, sorted", () => {
    expect(distinct(rows.map((r) => r.level))).toEqual(["100", "200", "300", "400"]);
    expect(distinct(rows.map((r) => r.faculty))).toEqual(["Computing and Informatics", "Engineering and Technology", "Pure and Applied Sciences"]);
  });
});

describe("setting a session's dues", () => {
  it("checks the fields the way the backend does", () => {
    expect(duesSessionErrors("2027/2028", "2500")).toEqual({});
    expect(duesSessionErrors(" 2027/2028 ", " 1000000 ")).toEqual({});
    expect(duesSessionErrors("2027-2028", "2500").session).toBe("Use the form 2026/2027.");
    expect(duesSessionErrors("27/28", "2500").session).toBe("Use the form 2026/2027.");
    expect(duesSessionErrors("2027/2029", "2500").session).toBe("The second year must follow the first.");
    for (const bad of ["", "0", "1000001", "2,500", "2500.50", "-5", "abc"]) expect(duesSessionErrors("2027/2028", bad).amountNaira, bad).toBeDefined();
  });

  it("suggests the session after the latest one", () => {
    expect(nextSession("2026/2027")).toBe("2027/2028");
    expect(nextSession(undefined)).toBe("2026/2027");
  });
});

describe("the payments ledger", () => {
  it("asks the API for the filters given", () => {
    expect(paymentsPath(defaultPaymentFilters, 0, 50)).toBe("/api/admin/payments?status=succeeded&limit=50");
    expect(paymentsPath({ status: "", kind: "sadaqah", from: "2026-12-01", to: "2026-12-31" }, 100, 100)).toBe(
      "/api/admin/payments?kind=sadaqah&from=2026-12-01&to=2026-12-31&limit=100&offset=100",
    );
  });

  it("fetches every page for the CSV, and stops on an error", async () => {
    const total = 230;
    const asked: string[] = [];
    const fetchPage = async (path: string): Promise<PaymentsPage> => {
      asked.push(path);
      const offset = Number(new URL(path, "http://x").searchParams.get("offset") ?? 0);
      const size = Math.min(PAYMENTS_PAGE_MAX, total - offset);
      return { payments: Array.from({ length: size }, (_, i) => payment({ reference: `MSSN-${offset + i}` })), count: total, totalKobo: 0 };
    };
    const all = await allPayments({ ...defaultPaymentFilters, kind: "dues" }, fetchPage);
    expect(Array.isArray(all) && all.length).toBe(230);
    expect(asked).toEqual([
      "/api/admin/payments?status=succeeded&kind=dues&limit=100",
      "/api/admin/payments?status=succeeded&kind=dues&limit=100&offset=100",
      "/api/admin/payments?status=succeeded&kind=dues&limit=100&offset=200",
    ]);

    // Exactly a page's worth: the count says there is nothing more to ask for.
    const one = await allPayments(defaultPaymentFilters, async () => ({ payments: Array.from({ length: 100 }, () => payment({})), count: 100, totalKobo: 0 }));
    expect(Array.isArray(one) && one.length).toBe(100);

    let calls = 0;
    const failing = await allPayments(defaultPaymentFilters, async () =>
      ++calls === 1 ? { payments: Array.from({ length: 100 }, () => payment({})), count: 150, totalKobo: 0 } : { error: "Please sign in to continue." },
    );
    expect(failing).toEqual({ error: "Please sign in to continue." });
  });
});

describe("CSV export", () => {
  it("quotes cells and stops names being read as formulas", () => {
    expect(csvCell("Aisha Bello")).toBe("Aisha Bello");
    expect(csvCell('Bello, "Aisha"')).toBe('"Bello, ""Aisha"""');
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+234")).toBe("'+234");
    expect(csvCell(null)).toBe("");
    expect(csvCell(2000)).toBe("2000");
  });

  it("writes dates in Lagos time", () => {
    expect(csvDateTime("2026-12-27T23:30:00.000Z")).toBe("2026-12-28 00:30");
    expect(csvDateTime("2026-06-01T08:05:00.000Z")).toBe("2026-06-01 09:05");
    expect(csvDateTime(null)).toBeNull();
  });

  it("exports dues by member", () => {
    const lines = duesCsv(rows.slice(0, 1).concat(rows[3]!)).split("\r\n");
    expect(lines[0]).toBe("﻿Name,Matric number,Level,Faculty,Department,Status,Amount (NGN),Paid on");
    expect(lines[1]).toBe("Aisha Bello,2022000101,300,Engineering and Technology,Computer Engineering,Paid,2000.00,2026-12-01 10:30");
    expect(lines[2]).toBe("Khadijah Salami,2025000606,100,Computing and Informatics,Computer Engineering,Unpaid,1500.50,");
    expect(lines[3]).toBe("");
  });

  it("exports payments, including ones whose payer has left", () => {
    const lines = paymentsCsv([
      payment({}),
      payment({ reference: "MSSN-FFFFFFFFFFFFFFFFFFFF", receiptReference: null, kind: "sadaqah", description: "Sadaqah", amountKobo: 50_000, status: "abandoned", paidAt: null, member: null }),
    ]).split("\r\n");
    expect(lines[0]).toBe("﻿Started,Paid on,Name,Matric number,Kind,Description,Status,Amount (NGN),Reference,Receipt");
    expect(lines[1]).toBe("2026-12-27 14:01,2026-12-27 14:05,Aisha Bello,2022000101,Dues,Annual dues 2026/2027,Paid,2000.00,MSSN-0123456789ABCDEF0123,RCP-2026-1A2B3C4D");
    expect(lines[2]).toBe("2026-12-27 14:01,,Deleted account,,Sadaqah,Sadaqah,Abandoned,500.00,MSSN-FFFFFFFFFFFFFFFFFFFF,");
  });
});
