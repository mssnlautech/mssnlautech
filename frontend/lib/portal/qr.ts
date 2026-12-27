import "server-only";
import QRCode from "qrcode";
import { ticketPayload } from "@/lib/ticketing";

/** SVG markup for a ticket's QR code, in brand deep green on white. The door's scanner reads it back with parseTicketCode. */
export function ticketQrSvg(code: string) {
  return QRCode.toString(ticketPayload(code), {
    type: "svg",
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#0d5239", light: "#ffffff" },
  });
}
