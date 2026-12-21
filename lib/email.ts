import { Resend } from "resend";
import { formatNaira } from "@/lib/format";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// Resend's shared sandbox sender (onboarding@resend.dev) only delivers to the
// Resend account's own address until a sending domain is verified — swap in
// a verified address (e.g. receipts@preem.ng) via RECEIPT_FROM_EMAIL once one exists.
const FROM = process.env.RECEIPT_FROM_EMAIL ?? "Preem <onboarding@resend.dev>";

// The gift shout-out is free text an artist writes about a specific fan --
// the closest thing to arbitrary user input these emails ever interpolate,
// so it gets escaped before landing in the HTML body.
function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendReceiptEmail({
  to,
  fanName,
  dropTitle,
  artistName,
  amountKobo,
  reference,
}: {
  to: string;
  fanName: string;
  dropTitle: string;
  artistName: string;
  amountKobo: number;
  reference: string;
}) {
  if (!resend) return;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://preem.ng";
  // fanName and dropTitle are user/artist-controlled -- never interpolate
  // them raw into HTML (same treatment as the gift emails below).
  const safeFanName = escapeHtml(fanName);
  const safeDropTitle = escapeHtml(dropTitle);
  const safeArtistName = escapeHtml(artistName);

  await resend.emails.send({
    from: FROM,
    to,
    subject: `Your receipt for "${dropTitle}"`,
    html: `
      <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
        <h2 style="margin-bottom: 4px;">Thanks, ${safeFanName}!</h2>
        <p style="color: #555;">You now have permanent streaming access to <strong>${safeDropTitle}</strong>${artistName ? ` by ${safeArtistName}` : ""}.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; color: #777;">Amount paid</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: right;">${formatNaira(amountKobo)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #777;">Reference</td>
            <td style="padding: 8px 0; text-align: right; font-family: monospace; font-size: 12px;">${reference}</td>
          </tr>
        </table>
        <p style="color: #555;">
          Stream it anytime at
          <a href="${appUrl}/fans" style="color: #1a1a1a;">My Music Collections</a>
          — enter the phone number you checked out with.
        </p>
        <p style="color: #aaa; font-size: 12px; margin-top: 32px;">No refunds once access is granted. Questions? Reply to this email.</p>
      </div>
    `,
  });
}

export async function sendGiftThankYouEmail({
  to,
  fanName,
  artistName,
  amountKobo,
  reference,
}: {
  to: string;
  fanName: string;
  artistName: string;
  amountKobo: number;
  reference?: string;
}) {
  if (!resend) return;

  const safeFanName = escapeHtml(fanName);
  const safeArtistName = escapeHtml(artistName);

  await resend.emails.send({
    from: FROM,
    to,
    subject: `Thanks for supporting ${safeArtistName}!`,
    html: `
      <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
        <h2 style="margin-bottom: 4px;">Thanks, ${safeFanName}!</h2>
        <p style="color: #555;">
          Your gift of <strong>${formatNaira(amountKobo)}</strong> went straight to
          <strong>${safeArtistName}</strong> — no middleman, no delay.
        </p>
        ${reference ? `<p style="color:#aaa;font-size:12px;margin-top:8px;">Reference: ${escapeHtml(reference)}</p>` : ""}
        <p style="color: #aaa; font-size: 12px; margin-top: 32px;">Questions? Reply to this email.</p>
      </div>
    `,
  });
}

export async function sendGiftShoutoutEmail({
  to,
  fanName,
  artistName,
  message,
}: {
  to: string;
  fanName: string;
  artistName: string;
  message: string;
}) {
  if (!resend) return;

  const safeFanName = escapeHtml(fanName);
  const safeArtistName = escapeHtml(artistName);
  const safeMessage = escapeHtml(message);

  await resend.emails.send({
    from: FROM,
    to,
    subject: `${safeArtistName} sent you a shout-out!`,
    html: `
      <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
        <h2 style="margin-bottom: 4px;">${safeArtistName} wanted to say thanks, ${safeFanName}</h2>
        <p style="color: #555; white-space: pre-wrap; border-left: 3px solid #eee; padding-left: 12px;">${safeMessage}</p>
        <p style="color: #aaa; font-size: 12px; margin-top: 32px;">Questions? Reply to this email.</p>
      </div>
    `,
  });
}

export async function sendTicketReceiptEmail({
  to,
  fanName,
  showTitle,
  showVenue,
  showCity,
  showStartAt,
  artistName,
  amountKobo,
  reference,
  ticketCode,
  ticketQrDataUrl,
  coverArtPath,
}: {
  to: string;
  fanName: string;
  showTitle: string;
  showVenue: string | null;
  showCity: string | null;
  showStartAt: string | null;
  artistName: string;
  amountKobo: number;
  reference: string;
  ticketCode?: string | null;
  ticketQrDataUrl?: string | null;
  coverArtPath?: string | null;
}) {
  if (!resend) return;

  const safeFanName = escapeHtml(fanName);
  const safeShowTitle = escapeHtml(showTitle);
  const safeArtistName = escapeHtml(artistName);

  let whenHow = "";
  if (showStartAt) {
    const d = new Date(showStartAt);
    const locale = d.toLocaleString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    const location = [showCity, showVenue].filter(Boolean).join(" · ");
    whenHow = `<tr><td style="padding: 8px 0; color: #777;">When</td><td style="padding: 8px 0; text-align: right;">${escapeHtml(locale)}</td></tr>`;
    if (location) {
      whenHow += `<tr><td style="padding: 8px 0; color: #777;">Where</td><td style="padding: 8px 0; text-align: right;">${escapeHtml(location)}</td></tr>`;
    }
  }

  await resend.emails.send({
    from: FROM,
    to,
    subject: `Your ticket to "${showTitle}"`,
    html: `
      <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
        ${coverArtPath ? `<img src="${escapeHtml(coverArtPath)}" alt="${safeShowTitle}" style="width: 100%; border-radius: 8px; margin-bottom: 16px;" />` : ""}
        <h2 style="margin-bottom: 4px;">See you there, ${safeFanName}!</h2>
        <p style="color: #555;">Your ticket to <strong>${safeShowTitle}</strong>${safeArtistName ? ` by ${safeArtistName}` : ""} is confirmed.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          ${whenHow}
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; color: #777;">Price paid</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: right;">${formatNaira(amountKobo)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #777;">Reference</td>
            <td style="padding: 8px 0; text-align: right; font-family: monospace; font-size: 12px;">${reference}</td>
          </tr>
        </table>
        ${ticketCode ? `<div style="margin: 20px 0; padding: 20px; border: 2px dashed #ddd; border-radius: 8px; text-align: center;">
          <div style="font-size: 11px; color: #777; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 8px;">Entry pass code</div>
          <div style="font-family: monospace; font-size: 24px; font-weight: bold; color: #1a1a1a; letter-spacing: 2px;">${escapeHtml(ticketCode)}</div>
          ${ticketQrDataUrl ? `<div style="margin-top: 12px;"><img src="${ticketQrDataUrl}" alt="QR code" style="width: 120px; height: 120px; border-radius: 4px;" /></div>` : ""}
          <div style="font-size: 11px; color: #aaa; margin-top: 4px;">Show this code — or scan the QR — at the venue for entry</div>
        </div>` : ""}
        <p style="color: #aaa; font-size: 12px; margin-top: 32px;">Keep your reference handy for entry. Questions? Reply to this email.</p>
      </div>
    `,
  });
}

export async function sendNewArtistSignupEmail({
  to,
  stageName,
  email,
  profileLink,
}: {
  to: string[];
  stageName: string;
  email: string;
  profileLink: string | null;
}) {
  if (!resend || to.length === 0) return;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://preem.ng";
  // All four fields are artist-controlled at signup time.
  const safeStageName = escapeHtml(stageName);
  const safeEmail = escapeHtml(email);
  const safeProfileLink = profileLink ? escapeHtml(profileLink) : null;

  await resend.emails.send({
    from: FROM,
    to,
    subject: `We have a new signup: ${stageName}`,
    html: `
      <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
        <h2 style="margin-bottom: 4px;">We have a new signup</h2>
        <p style="color: #555; margin-top: 0;">A new artist just joined Preem.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; color: #777;">Stage name</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: right;">${safeStageName}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; color: #777;">Email</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: right;">${safeEmail}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #777;">Profile link</td>
            <td style="padding: 8px 0; text-align: right;">${profileLink ? `<a href="${safeProfileLink}" rel="noopener noreferrer nofollow">${safeProfileLink}</a>` : "— none —"}</td>
          </tr>
        </table>
        <p style="color: #555;">
          See them in the <a href="${appUrl}/admin" style="color: #1a1a1a;">admin dashboard</a>.
        </p>
      </div>
    `,
  });
}

// Split-sheet invite: the drop owner named someone off-Preem as a paid
// contributor. Their share accrues on every sale but only pays out after
// they join Preem, get approved, and claim via the token link.
export async function sendSplitInviteEmail({
  to,
  contributorName,
  ownerName,
  trackTitle,
  dropTitle,
  shareBps,
  claimUrl,
}: {
  to: string;
  contributorName: string;
  ownerName: string;
  trackTitle: string;
  dropTitle: string;
  shareBps: number;
  claimUrl: string;
}) {
  if (!resend) return;

  const percent = (shareBps / 100).toFixed(shareBps % 100 === 0 ? 0 : 2);
  const safeName = escapeHtml(contributorName);
  const safeOwner = escapeHtml(ownerName);
  const safeTrack = escapeHtml(trackTitle);
  const safeDrop = escapeHtml(dropTitle);

  await resend.emails.send({
    from: FROM,
    to,
    subject: `${ownerName} added you as a contributor on "${trackTitle}"`,
    html: `
      <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
        <h2 style="margin-bottom: 4px;">Hi ${safeName},</h2>
        <p style="color: #555;"><strong>${safeOwner}</strong> listed you as a paid contributor on <strong>${safeTrack}</strong> (${safeDrop}) — <strong>${percent}%</strong> of the track's revenue is yours.</p>
        <p style="color: #555;">Your share is held for you. To claim it, join Preem as an artist and open your claim link after approval:</p>
        <p style="margin: 24px 0;"><a href="${claimUrl}" style="display: inline-block; background: #1a1a1a; color: #fff; padding: 12px 24px; border-radius: 999px; text-decoration: none; font-weight: bold;">Claim your ${percent}%</a></p>
        <p style="color: #999; font-size: 12px;">Already on Preem? Sign in and open the link above to claim. Questions? Reply to this email.</p>
      </div>
    `,
  });
}

export async function sendMerchReceiptEmail({
  to,
  fanName,
  itemTitle,
  quantity,
  amountKobo,
  reference,
}: {
  to: string;
  fanName: string;
  itemTitle: string;
  quantity: number;
  amountKobo: number;
  reference: string;
}) {
  if (!resend) return;
  const safeFan = escapeHtml(fanName);
  const safeItem = escapeHtml(itemTitle);
  await resend.emails.send({
    from: FROM,
    to,
    subject: `Your merch order — ${safeItem}`,
    html: `
      <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
        <h2 style="margin-bottom: 4px;">Thanks, ${safeFan}!</h2>
        <p style="color: #555;">Your order for <strong>${quantity} × ${safeItem}</strong> is confirmed. Preem ships it to you.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; color: #777;">Total paid</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: right;">${formatNaira(amountKobo)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #777;">Reference</td>
            <td style="padding: 8px 0; text-align: right; font-family: monospace; font-size: 12px;">${escapeHtml(reference)}</td>
          </tr>
        </table>
        <p style="color: #555;">Track your order in <a href="${process.env.NEXT_PUBLIC_APP_URL ?? "https://preem.ng"}/fans" style="color: #1a1a1a;">My Music Collections</a>.</p>
        <p style="color: #aaa; font-size: 12px; margin-top: 32px;">Questions? Reply to this email.</p>
      </div>
    `,
  });
}


export async function sendDistributionUnlockReceiptEmail({
  to,
  artistName,
  dropTitle,
  amountKobo,
  reference,
}: {
  to: string;
  artistName: string;
  dropTitle: string;
  amountKobo: number;
  reference: string;
}) {
  if (!resend) return;
  const safeArtist = escapeHtml(artistName);
  const safeDrop = escapeHtml(dropTitle);
  await resend.emails.send({
    from: FROM,
    to,
    subject: `Distribution unlocked — ${safeDrop}`,
    html: `
      <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
        <h2 style="margin-bottom: 4px;">Distribution unlocked</h2>
        <p style="color: #555;">
          Hi ${safeArtist}, your one-time distribution unlock for
          <strong>${safeDrop}</strong> is confirmed.
        </p>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; color: #777;">Amount</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: right;">${formatNaira(amountKobo)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #777;">Reference</td>
            <td style="padding: 8px 0; text-align: right; font-family: monospace; font-size: 12px;">${escapeHtml(reference)}</td>
          </tr>
        </table>
        <p style="color: #555;">Your release is now eligible for DSP delivery. Track its status on your drop page.</p>
        <p style="color: #aaa; font-size: 12px; margin-top: 32px;">Questions? Reply to this email.</p>
      </div>
    `,
  });
}
