import "server-only";

/**
 * Brevo credentials for newsletter signups, or null if not set up yet.
 * BREVO_API_KEY: Brevo → SMTP & API → API keys.
 * BREVO_LIST_ID: the number of the contact list subscribers are added to (Contacts → Lists).
 */
export function newsletterConfig() {
  const apiKey = process.env.BREVO_API_KEY;
  const listId = Number(process.env.BREVO_LIST_ID);
  if (!apiKey || !Number.isInteger(listId) || listId <= 0) return null;
  return { apiKey, listId };
}
