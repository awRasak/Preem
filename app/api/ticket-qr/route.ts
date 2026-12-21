import { NextResponse } from "next/server";
import QRCode from "qrcode";

// Generates a QR code PNG for a ticket code. Used by TicketPreview and the
// ticket receipt email so door staff can scan the code at the venue.
// No auth: the ticket code itself is the secret, and anyone who has it can
// already present it at the door. The QR just makes it scannable.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");

  if (!code || code.length < 4) {
    return NextResponse.json({ error: "Missing ticket code" }, { status: 400 });
  }

  try {
    const dataUrl = await QRCode.toDataURL(code, {
      type: "image/png",
      width: 400,
      margin: 2,
      color: {
        dark: "#000000",
        light: "#FFFFFF",
      },
    });

    // data:image/png;base64,<bytes>
    const base64 = dataUrl.split(",")[1];
    const buffer = Buffer.from(base64, "base64");

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: "Could not generate QR code" }, { status: 500 });
  }
}
