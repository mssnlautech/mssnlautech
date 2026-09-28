import "server-only";
import QRCode from "qrcode";

/** What the QR code encodes. The check-in scanner (admin area) will look the code up. */
export function ticketPayload(code: string) {
  return `MSSNLAUTECH:TICKET:${code}`;
}

/** SVG markup for a ticket's QR code, in brand deep green on white. */
export function ticketQrSvg(code: string) {
  return QRCode.toString(ticketPayload(code), {
    type: "svg",
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#0d5239", light: "#ffffff" },
  });
}
