import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { renderPromoCard } from "./promo-card";

describe("renderPromoCard", () => {
  it("renders a 1080x1920 PNG from square artwork", async () => {
    const artwork = new Uint8Array(
      await sharp({
        create: { width: 1500, height: 1500, channels: 3, background: { r: 40, g: 20, b: 60 } },
      })
        .png()
        .toBuffer(),
    );
    const png = await renderPromoCard({
      artwork,
      title: "Tom & Jerry <Remix>",
      artistName: "Test Artist",
      url: "https://preem.ng/artist/test-artist/tom-jerry",
    });
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBe(1080);
    expect(meta.height).toBe(1920);
  });
});
