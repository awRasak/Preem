import QRCode from "qrcode";

// Generates a PNG data URL for a ticket code, sized small enough to render
// inline in an email or on a ticket preview (300px side keeps the module
// sharp without blowing up the email payload). Falls back to null rather
// than throwing so a QR failure never blocks ticket delivery.
export async function ticketQrDataUrl(ticketCode: string): Promise<string | null> {
  try {
    return await QRCode.toDataURL(ticketCode, {
      type: "image/png",
      width: 300,
      margin: 2,
      color: {
        dark: "#000000",
        light: "#FFFFFF",
      },
    });
  } catch {
    return null;
  }
}
