import sharp from "sharp";

// Vertical 1080x1920 story card for a release: blurred artwork backdrop, the
// square cover, and the title, artist and link. Rendered with sharp so it runs
// on the server without ffmpeg or a browser.
const WIDTH = 1080;
const HEIGHT = 1920;
const COVER = 880;
const COVER_TOP = 420;

function esc(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function clip(input: string, max: number): string {
  const value = input.trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export async function renderPromoCard({
  artwork,
  title,
  artistName,
  url,
}: {
  artwork: Uint8Array;
  title: string;
  artistName: string;
  url: string;
}): Promise<Buffer> {
  const source = Buffer.from(artwork);
  const backdrop = await sharp(source)
    .resize(WIDTH, HEIGHT, { fit: "cover" })
    .blur(40)
    .modulate({ brightness: 0.45 })
    .png()
    .toBuffer();

  const roundMask = Buffer.from(
    `<svg width="${COVER}" height="${COVER}"><rect width="${COVER}" height="${COVER}" rx="48" fill="#fff"/></svg>`,
  );
  const cover = await sharp(source)
    .resize(COVER, COVER, { fit: "cover" })
    .composite([{ input: roundMask, blend: "dest-in" }])
    .png()
    .toBuffer();

  const shownTitle = clip(title, 36);
  const titleSize = shownTitle.length <= 18 ? 84 : shownTitle.length <= 26 ? 68 : 56;

  const overlay = Buffer.from(
    `<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <style>
        text { font-family: Helvetica, Arial, sans-serif; fill: #ffffff; }
      </style>
      <text x="${WIDTH / 2}" y="250" font-size="48" font-weight="700" text-anchor="middle" opacity="0.8">NEW ON PREEM</text>
      <text x="${WIDTH / 2}" y="1420" font-size="${titleSize}" font-weight="800" text-anchor="middle">${esc(shownTitle)}</text>
      <text x="${WIDTH / 2}" y="1510" font-size="50" font-weight="500" text-anchor="middle" opacity="0.85">${esc(clip(artistName, 40))}</text>
      <text x="${WIDTH / 2}" y="1700" font-size="44" font-weight="700" text-anchor="middle">Listen and buy on Preem</text>
      <text x="${WIDTH / 2}" y="1765" font-size="36" font-weight="400" text-anchor="middle" opacity="0.75">${esc(clip(url.replace(/^https?:\/\//, ""), 60))}</text>
    </svg>`,
  );

  return sharp(backdrop)
    .composite([
      { input: cover, top: COVER_TOP, left: Math.round((WIDTH - COVER) / 2) },
      { input: overlay, top: 0, left: 0 },
    ])
    .png()
    .toBuffer();
}
