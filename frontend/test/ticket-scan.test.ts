import jsQR from "jsqr";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { parseTicketCode, ticketPayload } from "@/lib/ticketing";

/**
 * A ticket's QR code as the camera sees it, drawn the way lib/portal/qr.ts draws it (brand deep
 * green on white, a one-module margin, level M), as the RGBA pixels the check-in page hands jsQR.
 */
function ticketFrame(code: string, pixelsPerModule: number) {
  const { modules } = QRCode.create(ticketPayload(code), { errorCorrectionLevel: "M" });
  const margin = 1;
  const side = (modules.size + margin * 2) * pixelsPerModule;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  const dark = [0x0d, 0x52, 0x39];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const row = Math.floor(y / pixelsPerModule) - margin;
      const col = Math.floor(x / pixelsPerModule) - margin;
      if (row < 0 || col < 0 || row >= modules.size || col >= modules.size || !modules.get(row, col)) continue;
      pixels.set(dark, (y * side + x) * 4);
    }
  }
  return { pixels, side };
}

describe("ticket scanning without the browser's QR reader (iPhones, Firefox)", () => {
  it("reads a ticket's dark green QR code back to its code, the way the door does", () => {
    const code = "T-0123456789ABCDEF";
    for (const pixelsPerModule of [3, 6]) {
      const { pixels, side } = ticketFrame(code, pixelsPerModule);
      const found = jsQR(pixels, side, side, { inversionAttempts: "dontInvert" });
      expect(found?.data, `${pixelsPerModule} px per module`).toBe(ticketPayload(code));
      expect(parseTicketCode(found!.data)).toBe(code);
    }
  });
});
