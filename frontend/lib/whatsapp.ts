// WhatsApp click-to-chat links (https://wa.me/<number>?text=...).

/**
 * A Nigerian number in local format ("08168624008", spaces allowed) in the international form
 * wa.me expects: country code, no plus, no leading zero ("2348168624008"). Throws on anything
 * else, so a typo in a content file fails the build instead of producing a dead link.
 */
export function toWhatsAppNumber(local: string) {
  const digits = local.replace(/[\s-]/g, "");
  if (/^0[789]\d{9}$/.test(digits)) return `234${digits.slice(1)}`;
  if (/^234[789]\d{9}$/.test(digits)) return digits;
  throw new Error(`Not a Nigerian mobile number: ${local}`);
}

/** "08168624008" -> "0816 862 4008", for display. */
export const formatLocalNumber = (local: string) => local.replace(/\s/g, "").replace(/^(\d{4})(\d{3})(\d{4})$/, "$1 $2 $3");

/** Opens a chat with `local` with `message` typed in, ready to send. */
export function whatsAppLink(local: string, message: string) {
  return `https://wa.me/${toWhatsAppNumber(local)}?text=${encodeURIComponent(message)}`;
}
