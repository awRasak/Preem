import { describe, expect, it } from "vitest";
import { ticketQrDataUrl } from "./ticket-qr";

describe("ticketQrDataUrl", () => {
  it("returns a PNG data URL for a valid ticket code", async () => {
    const result = await ticketQrDataUrl("PREEM-ABCD1234");
    expect(result).not.toBeNull();
    expect(result).toMatch(/^data:image\/png;base64,/);
  });

  it("returns a non-empty data URL", async () => {
    const result = await ticketQrDataUrl("PREEM-TEST123");
    expect(result).not.toBeNull();
    // Base64 content should be substantial
    const base64 = result!.split(",")[1];
    expect(base64.length).toBeGreaterThan(100);
  });

  it("handles empty string gracefully", async () => {
    const result = await ticketQrDataUrl("");
    // QRCode.toDataURL may succeed or fail; either way no throw
    expect(typeof result === "string" || result === null).toBe(true);
  });

  it("produces different QR codes for different inputs", async () => {
    const a = await ticketQrDataUrl("PREEM-AAAA1111");
    const b = await ticketQrDataUrl("PREEM-BBBB2222");
    expect(a).not.toBe(b);
  });
});
