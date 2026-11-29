import type { FanIdentity } from "@/lib/fan-identity";

export type PurchaseIdentity = {
  fan_user_id: string | null;
  fan_email: string | null;
  fan_phone: string | null;
};

export function purchaseMatchesIdentity(
  purchase: PurchaseIdentity,
  identity: FanIdentity,
): boolean {
  if (identity.kind === "user") {
    if (purchase.fan_user_id && purchase.fan_user_id === identity.userId) {
      return true;
    }
    if (
      identity.email &&
      purchase.fan_email &&
      purchase.fan_email.trim().toLowerCase() === identity.email.trim().toLowerCase()
    ) {
      return true;
    }
    return false;
  }

  if (
    purchase.fan_phone &&
    purchase.fan_phone === identity.session.phone &&
    purchase.fan_email &&
    purchase.fan_email.trim().toLowerCase() === identity.session.email.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

export function anyPurchaseMatchesIdentity(
  purchases: PurchaseIdentity[],
  identity: FanIdentity,
): boolean {
  return purchases.some((p) => purchaseMatchesIdentity(p, identity));
}
