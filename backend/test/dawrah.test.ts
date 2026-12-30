import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dawrahCsvExport, parseDawrahCsv } from "../src/dawrah/csv";
import { attendancePercent, isCertificateEligible, normalisePhoneNumber } from "../src/domain/dawrah";
import { GOOD_CAPTCHA, call, createSignedInUser, giveRole, makeApp, nextId, type TestApp } from "./helpers";

let t: TestApp;

beforeAll(async () => {
  t = await makeApp();
});
afterAll(async () => {
  await t.close();
});

const json = <T = Record<string, unknown>>(res: { body: string }) => JSON.parse(res.body) as T;
const errCode = (res: { body: string }) => json<{ error: { code: string } }>(res).error.code;

describe("dawrah domain helpers", () => {
  it("normalises Nigerian local, spreadsheet-stripped, and E.164 phone numbers", () => {
    expect(normalisePhoneNumber("0801 234 5678")).toBe("+2348012345678");
    expect(normalisePhoneNumber("8012345678")).toBe("+2348012345678");
    expect(normalisePhoneNumber("2348012345678")).toBe("+2348012345678");
    expect(normalisePhoneNumber("+234-801-234-5678")).toBe("+2348012345678");
    expect(normalisePhoneNumber("00447911123456")).toBe("+447911123456");
  });

  it("gives every registered attendee a certificate: one day is enough", () => {
    expect(attendancePercent(0)).toBe(0);
    expect(attendancePercent(1)).toBe(33);
    expect(attendancePercent(2)).toBe(67);
    expect(attendancePercent(3)).toBe(100);
    expect(isCertificateEligible(0)).toBe(false);
    expect(isCertificateEligible(1)).toBe(true);
    expect(isCertificateEligible(2)).toBe(true);
    expect(isCertificateEligible(3)).toBe(true);
  });
});

describe("dawrah attendance, CSV import, and certificate unlocking", () => {
  it("keeps check-in codes private on public status and gates admin endpoints by role", async () => {
    const pub = await call(t, "GET", "/api/dawrah/status");
    expect(pub.statusCode).toBe(200);
    const body = json<{ totalDays: number; thresholdPercent: number; days: Array<{ dayNumber: number; title: string; isOpen: boolean }> }>(pub);
    expect(body.totalDays).toBe(3);
    expect(body.thresholdPercent).toBe(33);
    expect((body as unknown as { minDays: number }).minDays).toBe(1);
    expect(body.days).toHaveLength(3);
    expect("checkInCode" in body.days[0]!).toBe(false);

    const member = await createSignedInUser(t);
    expect((await call(t, "GET", "/api/admin/dawrah", undefined, { cookie: member.cookie })).statusCode).toBe(403);

    await giveRole(t.db, member.body.matricNumber as string, "welfare");
    expect((await call(t, "GET", "/api/admin/dawrah", undefined, { cookie: member.cookie })).statusCode).toBe(403);

    await giveRole(t.db, member.body.matricNumber as string, "madrasah_coordinator");
    expect((await call(t, "GET", "/api/admin/dawrah", undefined, { cookie: member.cookie })).statusCode).toBe(200);

    const organizer = await createSignedInUser(t);
    await giveRole(t.db, organizer.body.matricNumber as string, "dawrah_organizer");
    expect((await call(t, "GET", "/api/admin/dawrah", undefined, { cookie: organizer.cookie })).statusCode).toBe(200);
  });

  it("transfers Day 1 CSV, accepts Day 2 and Day 3 check-ins, and issues a verifiable certificate from the first day", async () => {
    const admin = await createSignedInUser(t);
    await giveRole(t.db, admin.body.matricNumber as string, "pro");
    // Certificates start hidden; this flow is about what attendees see once they are released.
    expect((await call(t, "PUT", "/api/admin/dawrah/certificates/release", { released: true }, { cookie: admin.cookie })).statusCode).toBe(200);

    // 1. Transfer Day 1 attendance from external system via CSV (Google Forms style headers + Excel stripped leading 0).
    const n = nextId();
    const email1 = `aisha.dawrah${n}@gmail.com`;
    const email2 = `musa.dawrah${n}@gmail.com`;
    const csvText = [
      "Timestamp,Official Name,Gmail Address,Phone Number",
      `2026-12-08 09:15:00,"Aisha Bello",${email1},8012345678`,
      `2026-12-08 09:20:00,"Musa Ibrahim",${email2},08123456789`,
      `2026-12-08 09:25:00,"Aisha Bello",${email1.toUpperCase()},08012345678`,
      `2026-12-08 09:30:00,"Bad Row",not-an-email,123`,
      `2026-12-08 09:35:00,"No Email","",08012345678`,
    ].join("\n");

    const imported = await call(t, "POST", "/api/admin/dawrah/import", { dayNumber: 1, csvText }, { cookie: admin.cookie });
    expect(imported.statusCode).toBe(200);
    expect(json(imported)).toMatchObject({
      dayNumber: 1,
      imported: 3,
      alreadyPresent: 0,
      newAttendees: 3,
      duplicatesInFile: 1,
    });
    expect(json<{ skipped: unknown[] }>(imported).skipped).toHaveLength(1);
    expect(json<{ skipped: Array<{ reason: string }> }>(imported).skipped[0]?.reason).toContain("email");
    expect(json<{ warnings: unknown[] }>(imported).warnings).toHaveLength(1);

    // 2. Trying to open Day 2 without a code is rejected.
    const openWithoutCode = await call(t, "PATCH", "/api/admin/dawrah/days/2", { isOpen: true }, { cookie: admin.cookie });
    expect(openWithoutCode.statusCode).toBe(400);
    expect(errCode(openWithoutCode)).toBe("checkin_code_required");

    // Open Day 2 with a code.
    const openDay2 = await call(
      t,
      "PATCH",
      "/api/admin/dawrah/days/2",
      { isOpen: true, checkInCode: "DAWRAH-D2" },
      { cookie: admin.cookie },
    );
    expect(openDay2.statusCode).toBe(200);

    // 3. Day 3 is still closed; public check-in refuses it.
    const closedAttempt = await call(t, "POST", "/api/dawrah/check-in", {
      dayNumber: 3,
      officialName: "Aisha Bello",
      email: email1,
      phoneNumber: "08012345678",
      checkInCode: "DAWRAH-D3",
      turnstileToken: GOOD_CAPTCHA,
    });
    expect(closedAttempt.statusCode).toBe(409);
    expect(errCode(closedAttempt)).toBe("dawrah_day_closed");

    // Wrong code for Day 2 is refused.
    const wrongCode = await call(t, "POST", "/api/dawrah/check-in", {
      dayNumber: 2,
      officialName: "Aisha Bello",
      email: email1,
      phoneNumber: "08012345678",
      checkInCode: "WRONG-CODE",
      turnstileToken: GOOD_CAPTCHA,
    });
    expect(wrongCode.statusCode).toBe(403);
    expect(errCode(wrongCode)).toBe("invalid_checkin_code");

    // Bad Turnstile is refused.
    const badCaptcha = await call(t, "POST", "/api/dawrah/check-in", {
      dayNumber: 2,
      officialName: "Aisha Bello",
      email: email1,
      phoneNumber: "08012345678",
      checkInCode: "DAWRAH-D2",
      turnstileToken: "nope",
    });
    expect(badCaptcha.statusCode).toBe(400);
    expect(errCode(badCaptcha)).toBe("captcha_failed");

    // The Day 1 import already issued both attendees a certificate.
    const afterImport = await call(t, "POST", "/api/dawrah/lookup", { email: email2, turnstileToken: GOOD_CAPTCHA });
    expect(json(afterImport)).toMatchObject({ progress: { attendedDays: 1, eligible: true, certificate: { attendedDays: 1 } } });

    // Valid Day 2 check-in -> 2 of 3 days keeps the certificate.
    const day2Res = await call(t, "POST", "/api/dawrah/check-in", {
      dayNumber: 2,
      officialName: "Aisha O. Bello",
      email: email1,
      phoneNumber: "08012345678",
      checkInCode: "dawrah-d2",
      turnstileToken: GOOD_CAPTCHA,
    });
    expect(day2Res.statusCode).toBe(200);
    const day2Body = json<{
      status: string;
      progress: {
        officialName: string;
        attendedDays: number;
        totalDays: number;
        percentage: number;
        eligible: boolean;
        certificate: null | { verificationCode: string; attendedDays: number };
      };
    }>(day2Res);
    expect(day2Body.status).toBe("checked_in");
    expect(day2Body.progress.officialName).toBe("Aisha O. Bello");
    expect(day2Body.progress.attendedDays).toBe(2);
    expect(day2Body.progress.percentage).toBe(67);
    expect(day2Body.progress.eligible).toBe(true);
    expect(day2Body.progress.certificate).not.toBeNull();
    expect(day2Body.progress.certificate!.attendedDays).toBe(2);
    const day2Code = day2Body.progress.certificate!.verificationCode;

    // 4. Open Day 3 and check in -> 3/3 keeps the same certificate, now showing 3 days.
    await call(t, "PATCH", "/api/admin/dawrah/days/3", { isOpen: true, checkInCode: "DAWRAH-D3" }, { cookie: admin.cookie });
    const day3Res = await call(t, "POST", "/api/dawrah/check-in", {
      dayNumber: 3,
      officialName: "Aisha O. Bello",
      email: email1,
      phoneNumber: "08012345678",
      checkInCode: "DAWRAH-D3",
      turnstileToken: GOOD_CAPTCHA,
    });
    expect(day3Res.statusCode).toBe(200);
    const day3Body = json<{
      status: string;
      progress: {
        attendedDays: number;
        percentage: number;
        eligible: boolean;
        certificate: { verificationCode: string; officialName: string; attendedDays: number; totalDays: number; issuedOn: string } | null;
      };
    }>(day3Res);
    expect(day3Body.progress.attendedDays).toBe(3);
    expect(day3Body.progress.percentage).toBe(100);
    expect(day3Body.progress.eligible).toBe(true);
    expect(day3Body.progress.certificate).not.toBeNull();
    const certCode = day3Body.progress.certificate!.verificationCode;
    expect(certCode).toMatch(/^DW-[0-9A-F]{12}$/);
    expect(certCode).toBe(day2Code);
    expect(day3Body.progress.certificate!.attendedDays).toBe(3);

    // 5. Public certificate verification exposes no PII (no email/phone).
    const verifyRes = await call(t, "GET", `/api/dawrah/certificates/${certCode.toLowerCase()}`);
    expect(verifyRes.statusCode).toBe(200);
    const verified = json<{ certificate: Record<string, unknown> }>(verifyRes).certificate;
    expect(verified).toMatchObject({
      verificationCode: certCode,
      officialName: "Aisha O. Bello",
      attendedDays: 3,
      totalDays: 3,
    });
    expect("email" in verified).toBe(false);
    expect("phoneNumber" in verified).toBe(false);

    // 6. Public lookup works with Gmail + Turnstile.
    const lookupRes = await call(t, "POST", "/api/dawrah/lookup", { email: email1, turnstileToken: GOOD_CAPTCHA });
    expect(lookupRes.statusCode).toBe(200);
    expect(json<{ progress: { certificate: { verificationCode: string } } }>(lookupRes).progress.certificate.verificationCode).toBe(certCode);

    // 7. Dropping to 2 days, then 1, keeps the certificate; dropping to none deactivates it;
    //    re-marking restores the same code.
    const mark = (dayNumber: number, present: boolean) =>
      call(
        t,
        "POST",
        "/api/admin/dawrah/attendance",
        { officialName: "Aisha O. Bello", email: email1, phoneNumber: "08012345678", dayNumber, present },
        { cookie: admin.cookie },
      );
    const unmark3 = await mark(3, false);
    expect(unmark3.statusCode).toBe(200);
    expect(json<{ attendedDays: number; certificate: { verificationCode: string; attendedDays: number } }>(unmark3)).toMatchObject({
      attendedDays: 2,
      certificate: { verificationCode: certCode, attendedDays: 2 },
    });
    expect((await call(t, "GET", `/api/dawrah/certificates/${certCode}`)).statusCode).toBe(200);

    const unmark2 = await mark(2, false);
    expect(unmark2.statusCode).toBe(200);
    expect(json(unmark2)).toMatchObject({ attendedDays: 1, certificate: { verificationCode: certCode, attendedDays: 1 } });
    const unmark1 = await mark(1, false);
    expect(unmark1.statusCode).toBe(200);
    expect(json(unmark1)).toMatchObject({ attendedDays: 0, certificate: null });
    expect((await call(t, "GET", `/api/dawrah/certificates/${certCode}`)).statusCode).toBe(404);

    expect(json<{ certificate: { verificationCode: string } }>(await mark(1, true)).certificate.verificationCode).toBe(certCode);
    expect((await mark(2, true)).statusCode).toBe(200);
    const remark = await mark(3, true);
    expect(remark.statusCode).toBe(200);
    expect(json<{ certificate: { verificationCode: string } }>(remark).certificate.verificationCode).toBe(certCode);

    // 8. Export CSV filters eligible attendees properly (email1 is 3/3 eligible; email2, with their
    //    only day unmarked, has none and is not).
    const unmarkMusa = await call(
      t,
      "POST",
      "/api/admin/dawrah/attendance",
      { officialName: "Musa Ibrahim", email: email2, phoneNumber: "08123456789", dayNumber: 1, present: false },
      { cookie: admin.cookie },
    );
    expect(json(unmarkMusa)).toMatchObject({ attendedDays: 0, certificate: null });
    const csvRes = await call(t, "GET", "/api/admin/dawrah/export.csv?filter=eligible", undefined, { cookie: admin.cookie });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.body).toContain(email1);
    expect(csvRes.body).not.toContain(email2);
    expect(csvRes.body).toContain(certCode);
  });

  it("keeps certificates hidden from attendees until organisers release them", async () => {
    const admin = await createSignedInUser(t);
    await giveRole(t.db, admin.body.matricNumber as string, "dawrah_organizer");
    const release = (released: boolean, cookie = admin.cookie) =>
      call(t, "PUT", "/api/admin/dawrah/certificates/release", { released }, { cookie });

    expect((await release(false)).statusCode).toBe(200);
    const email = `hidden.dawrah${nextId()}@gmail.com`;
    for (const dayNumber of [1, 2]) {
      const marked = await call(
        t,
        "POST",
        "/api/admin/dawrah/attendance",
        { officialName: "Zainab Hidden", email, phoneNumber: "08012345678", dayNumber, present: true },
        { cookie: admin.cookie },
      );
      expect(marked.statusCode).toBe(200);
    }

    // Organisers see the issued certificate; attendees don't, and its code doesn't verify yet.
    const overview = json<{
      stats: { certificatesReleased: boolean };
      attendees: Array<{ email: string; certificate: { verificationCode: string } | null }>;
    }>(await call(t, "GET", "/api/admin/dawrah", undefined, { cookie: admin.cookie }));
    expect(overview.stats.certificatesReleased).toBe(false);
    const code = overview.attendees.find((a) => a.email === email)!.certificate!.verificationCode;
    expect(json<{ certificatesReleased: boolean }>(await call(t, "GET", "/api/dawrah/status")).certificatesReleased).toBe(false);
    const hidden = await call(t, "POST", "/api/dawrah/lookup", { email, turnstileToken: GOOD_CAPTCHA });
    expect(json(hidden)).toMatchObject({ progress: { attendedDays: 2, eligible: true, certificatesReleased: false, certificate: null } });
    expect((await call(t, "GET", `/api/dawrah/certificates/${code}`)).statusCode).toBe(404);

    // Only Dawrah staff can release them.
    const member = await createSignedInUser(t);
    expect((await release(true, member.cookie)).statusCode).toBe(403);

    const released = await release(true);
    expect(released.statusCode).toBe(200);
    expect(json(released)).toMatchObject({ certificatesReleased: true });
    const shown = await call(t, "POST", "/api/dawrah/lookup", { email, turnstileToken: GOOD_CAPTCHA });
    expect(json(shown)).toMatchObject({ progress: { certificatesReleased: true, certificate: { verificationCode: code } } });
    expect((await call(t, "GET", `/api/dawrah/certificates/${code}`)).statusCode).toBe(200);
  });

  it("escapes CSV formula characters on export and rejects CSV without required headers", () => {
    expect(() => parseDawrahCsv("Name,Phone\nAli,08012345678")).toThrow();
    expect(parseDawrahCsv("Official Name,Email\nAli Bello,not-an-email").rows[0]).toMatchObject({
      email: "not-an-email",
      phoneNumber: null,
    });
    const csv = dawrahCsvExport([
      {
        id: "1",
        officialName: "=cmd()",
        email: "ali@gmail.com",
        phoneNumber: "+2348012345678",
        attendedDays: 3,
        totalDays: 3,
        percentage: 100,
        thresholdPercent: 67,
        minDays: 2,
        eligible: true,
        days: { 1: true, 2: true, 3: true },
        certificate: {
          verificationCode: "DW-1234567890AB",
          officialName: "=cmd()",
          attendedDays: 3,
          totalDays: 3,
          issuedOn: "2026-12-09",
        },
        updatedAt: "2026-12-09T10:00:00.000Z",
      },
    ]);
    expect(csv).toContain("'=cmd()");
  });
});
