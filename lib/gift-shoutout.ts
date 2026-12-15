import type { SupabaseClient } from "@supabase/supabase-js";
import { sendGiftShoutoutEmail } from "@/lib/email";

// Sent when an artist hasn't written their own thank-you text. It is a neutral
// line the artist can replace in their profile at any time.
export const DEFAULT_SHOUTOUT_MESSAGE =
  "Thank you so much for the gift and for supporting my music. It means a lot.";

// Sends the artist's shout-out for a confirmed gift. Claims the gift before
// sending so a webhook retry and an admin click can't both send it, and
// releases the claim if the email fails so it can be retried.
export async function sendGiftShoutout(
  admin: SupabaseClient,
  giftId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: gift } = await admin
    .from("gifts")
    .select("id, status, fan_email, fan_name, shoutout_sent_at, artists(stage_name, thank_you_text)")
    .eq("id", giftId)
    .single();

  if (!gift) return { ok: false, error: "Gift not found" };
  if (gift.status !== "success") return { ok: false, error: "Gift is not paid yet" };
  if (gift.shoutout_sent_at) return { ok: false, error: "Shout-out already sent" };

  type WithArtist =
    | { stage_name: string; thank_you_text: string | null }
    | { stage_name: string; thank_you_text: string | null }[]
    | null;
  const artist = Array.isArray(gift.artists)
    ? (gift.artists as WithArtist[])[0]
    : (gift.artists as WithArtist);
  const artistName = (artist as { stage_name: string } | null)?.stage_name ?? "An artist";
  const message =
    (artist as { thank_you_text: string | null } | null)?.thank_you_text?.trim() ||
    DEFAULT_SHOUTOUT_MESSAGE;

  const { data: claimed } = await admin
    .from("gifts")
    .update({ shoutout_sent_at: new Date().toISOString() })
    .eq("id", giftId)
    .is("shoutout_sent_at", null)
    .select("id")
    .maybeSingle();
  if (!claimed) return { ok: false, error: "Shout-out already sent" };

  try {
    await sendGiftShoutoutEmail({
      to: gift.fan_email,
      fanName: gift.fan_name,
      artistName,
      message,
    });
  } catch (err) {
    await admin.from("gifts").update({ shoutout_sent_at: null }).eq("id", giftId);
    console.error("sendGiftShoutout failed:", err);
    return { ok: false, error: "Could not send the shout-out email." };
  }

  return { ok: true };
}
