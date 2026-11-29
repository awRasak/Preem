import { createAdminClient } from "@/lib/supabase/admin";

// DB-backed throttle for unauthenticated surfaces. Unlike the in-memory
// limiter this survives serverless instance churn; keys are hashed-ish by
// including a namespace plus a server-controlled identifier (phone/email
// where available) rather than trusting only x-forwarded-for.
export async function rateLimitDb(
  key: string,
  { windowMs, max }: { windowMs: number; max: number },
): Promise<{ allowed: boolean; retryAfterMs: number }> {
  const admin = createAdminClient();
  const since = new Date(Date.now() - windowMs).toISOString();

  // Drop hits outside the window for this key.
  await admin.from("rate_limit_hits").delete().eq("key", key).lt("created_at", since);

  const { count } = await admin
    .from("rate_limit_hits")
    .select("id", { count: "exact", head: true })
    .eq("key", key)
    .gte("created_at", since);

  if ((count ?? 0) >= max) {
    const { data: oldest } = await admin
      .from("rate_limit_hits")
      .select("created_at")
      .eq("key", key)
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    const retryAfterMs = oldest
      ? Math.max(0, new Date(oldest.created_at).getTime() + windowMs - Date.now())
      : windowMs;
    return { allowed: false, retryAfterMs };
  }

  await admin.from("rate_limit_hits").insert({ key });
  return { allowed: true, retryAfterMs: 0 };
}
