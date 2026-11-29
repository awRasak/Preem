import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  PHONE_SESSION_COOKIE,
  verifyPhoneSessionCookieValue,
  type PhoneSession,
} from "@/lib/phone-session";

// How the current visitor identifies as a fan: a Supabase auth account, the
// signed phone-session pair from a past checkout, or nothing at all.
export type FanIdentity =
  | { kind: "user"; userId: string; email: string | null }
  | { kind: "phone"; session: PhoneSession };

export async function getFanIdentity(): Promise<FanIdentity | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // A Supabase email is only a fan identity for accounts that are NOT artists.
  // Artist signup used to create email-confirmed accounts for any address;
  // trusting that email would let those accounts read guest purchases that
  // happened to use the same address. Artists can still use their signed
  // phone session from checkout.
  if (user) {
    const { data: roleRow } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();
    const isArtist = roleRow?.role === "artist";
    return {
      kind: "user",
      userId: user.id,
      email: isArtist ? null : user.email ?? null,
    };
  }

  const cookieStore = await cookies();
  const session = verifyPhoneSessionCookieValue(
    cookieStore.get(PHONE_SESSION_COOKIE)?.value,
  );
  if (session) return { kind: "phone", session };
  return null;
}
