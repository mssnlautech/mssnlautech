import type { Mail } from "./mailer";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Names are user-supplied, so they are escaped. Links are built by us from the app origin and
// a token and are only ever placed in an href after escaping.
function layout(heading: string, paragraphs: string[], action?: { label: string; url: string }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${p}</p>`).join("");
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="background:#0d5239;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${escapeHtml(action.label)}</a></p>` +
      `<p style="margin:0 0 16px;color:#555;font-size:13px">If the button does not work, copy this link into your browser:<br>${escapeHtml(action.url)}</p>`
    : "";
  // A complete document with a charset: bare fragments are rendered inconsistently and score worse
  // with spam filters. No images, no external resources, and the only links are to APP_URL.
  const content = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111"><h2 style="margin:0 0 16px">${escapeHtml(heading)}</h2>${body}${button}<p style="margin:24px 0 0;color:#555;font-size:13px">MSSN LAUTECH</p></div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(heading)}</title></head><body style="margin:0;padding:24px;background:#ffffff">${content}</body></html>`;
}

const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] || "there";

export function verificationEmail(p: { to: string; name: string; url: string }): Mail {
  const greeting = `Assalamu alaikum ${firstName(p.name)},`;
  return {
    to: p.to,
    subject: "Confirm your email address",
    text: `${greeting}\n\nConfirm your email address to finish setting up your MSSN LAUTECH account. This link works for 24 hours:\n${p.url}\n\nIf you did not create an account, you can ignore this email.`,
    html: layout(
      "Confirm your email address",
      [escapeHtml(greeting), "Confirm your email address to finish setting up your MSSN LAUTECH account. This link works for 24 hours.", "If you did not create an account, you can ignore this email."],
      { label: "Confirm email", url: p.url },
    ),
  };
}

export function passwordResetEmail(p: { to: string; name: string; url: string }): Mail {
  const greeting = `Assalamu alaikum ${firstName(p.name)},`;
  return {
    to: p.to,
    subject: "Reset your password",
    text: `${greeting}\n\nUse this link to choose a new password. It works once and expires in 1 hour:\n${p.url}\n\nIf you did not ask for this, ignore this email and your password stays as it is.`,
    html: layout(
      "Reset your password",
      [escapeHtml(greeting), "Use the button to choose a new password. The link works once and expires in 1 hour.", "If you did not ask for this, ignore this email and your password stays as it is."],
      { label: "Choose a new password", url: p.url },
    ),
  };
}

/** Sent to the owner of an address when someone tries to register with it again. */
export function accountExistsEmail(p: { to: string; name: string; signInUrl: string }): Mail {
  const greeting = `Assalamu alaikum ${firstName(p.name)},`;
  return {
    to: p.to,
    subject: "Someone tried to register with your email",
    text: `${greeting}\n\nSomeone tried to create an MSSN LAUTECH account with this email address, but it already has one. If that was you, sign in instead (or reset your password if you forgot it): ${p.signInUrl}\n\nIf it was not you, no action is needed.`,
    html: layout(
      "You already have an account",
      [escapeHtml(greeting), "Someone tried to create an MSSN LAUTECH account with this email address, but it already has one. If that was you, sign in instead, or reset your password if you forgot it.", "If it was not you, no action is needed."],
      { label: "Go to sign in", url: p.signInUrl },
    ),
  };
}

/** Deliberately vague about why, so the email does not become a way to probe other people's details. */
export function registrationIncompleteEmail(p: { to: string; name: string; contactEmail: string }): Mail {
  const greeting = `Assalamu alaikum ${firstName(p.name)},`;
  return {
    to: p.to,
    subject: "We could not complete your registration",
    text: `${greeting}\n\nWe could not complete your MSSN LAUTECH registration with the details you submitted. Please check them and try again. If this keeps happening, contact us at ${p.contactEmail}.`,
    html: layout(
      "We could not complete your registration",
      [escapeHtml(greeting), "We could not complete your MSSN LAUTECH registration with the details you submitted. Please check them and try again.", `If this keeps happening, contact us at ${escapeHtml(p.contactEmail)}.`],
    ),
  };
}

/** Welfare found a hostel. Hostel details are typed by a Welfare officer, so they are escaped like names. */
export function hostelMatchedEmail(p: { to: string; name: string; reference: string; hostelName: string; area: string; contact: string; url: string }): Mail {
  const greeting = `Assalamu alaikum ${firstName(p.name)},`;
  const details = `${p.hostelName}, ${p.area}. Contact: ${p.contact}`;
  return {
    to: p.to,
    subject: `Hostel request ${p.reference}: we found a match`,
    text: `${greeting}\n\nThe Welfare Directorate has matched your hostel request ${p.reference}:\n${details}\n\nInspect the room in person before paying anything, and pay the landlord directly. MSSN never asks for rent or agent fees.\n\nDetails are also in your portal: ${p.url}`,
    html: layout(
      "We found you a hostel",
      [
        escapeHtml(greeting),
        `The Welfare Directorate has matched your hostel request ${escapeHtml(p.reference)}:`,
        `<strong>${escapeHtml(p.hostelName)}</strong>, ${escapeHtml(p.area)}<br>Contact: ${escapeHtml(p.contact)}`,
        "Inspect the room in person before paying anything, and pay the landlord directly. MSSN never asks for rent or agent fees.",
      ],
      { label: "View in your portal", url: p.url },
    ),
  };
}

/**
 * Deliberately says nothing about the request or the decision: an inbox is not a private place,
 * and the details stay in the portal.
 */
export function emergencyDecidedEmail(p: { to: string; name: string; reference: string; url: string }): Mail {
  const greeting = `Assalamu alaikum ${firstName(p.name)},`;
  return {
    to: p.to,
    subject: `Emergency request ${p.reference}: there's an update`,
    text: `${greeting}\n\nThe Welfare Directorate has reviewed your emergency request ${p.reference}. Sign in to your portal to read their reply: ${p.url}`,
    html: layout(
      "Your emergency request has an update",
      [escapeHtml(greeting), `The Welfare Directorate has reviewed your emergency request ${escapeHtml(p.reference)}. Sign in to your portal to read their reply.`],
      { label: "Open your portal", url: p.url },
    ),
  };
}

export function ticketEmail(p: { to: string; name: string; eventTitle: string; when: string; venue: string; code: string; url: string }): Mail {
  const greeting = `Assalamu alaikum ${firstName(p.name)},`;
  return {
    to: p.to,
    subject: `Your ticket: ${p.eventTitle}`,
    text: `${greeting}\n\nYou're registered for ${p.eventTitle}.\nWhen: ${p.when}\nWhere: ${p.venue}\nTicket code: ${p.code}\n\nShow the QR code in your portal at the entrance: ${p.url}`,
    html: layout(
      "You're registered",
      [
        escapeHtml(greeting),
        `You're registered for <strong>${escapeHtml(p.eventTitle)}</strong>.`,
        `When: ${escapeHtml(p.when)}<br>Where: ${escapeHtml(p.venue)}<br>Ticket code: <strong>${escapeHtml(p.code)}</strong>`,
        "Show the QR code in your portal at the entrance.",
      ],
      { label: "Open your ticket", url: p.url },
    ),
  };
}

export function paymentReceiptEmail(p: { to: string; name: string; description: string; amount: string; receipt: string; paidOn: string; url: string }): Mail {
  const greeting = `Assalamu alaikum ${firstName(p.name)},`;
  return {
    to: p.to,
    subject: `Receipt ${p.receipt}: ${p.description}`,
    text: `${greeting}\n\nWe received your payment. JazakAllahu khairan.\n${p.description}: ${p.amount}\nReceipt: ${p.receipt}\nPaid on: ${p.paidOn}\n\nYour payment history is in your portal: ${p.url}`,
    html: layout(
      "Payment received",
      [
        escapeHtml(greeting),
        "We received your payment. JazakAllahu khairan.",
        `${escapeHtml(p.description)}: <strong>${escapeHtml(p.amount)}</strong><br>Receipt: ${escapeHtml(p.receipt)}<br>Paid on: ${escapeHtml(p.paidOn)}`,
      ],
      { label: "View your payments", url: p.url },
    ),
  };
}

/** Confirms a Golden Ink entry once the essay is safely stored. */
export function goldenInkReceivedEmail(p: { to: string; name: string; category: string; question: number }): Mail {
  const greeting = `Assalamu alaikum ${firstName(p.name)},`;
  const received = `We have received your Golden Ink Essay Competition entry: ${p.category}, question ${p.question}.`;
  const next = "Every essay is read by a person. Your score, written feedback and certificate will be sent to this address after judging. Each person may enter once, so this entry is final.";
  return {
    to: p.to,
    subject: "Golden Ink: we have received your essay",
    text: `${greeting}\n\n${received}\n\n${next}`,
    html: layout("We have received your essay", [escapeHtml(greeting), escapeHtml(received), next]),
  };
}
