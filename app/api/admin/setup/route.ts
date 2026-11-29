import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";
import { clientIp } from "@/lib/rate-limit";
import { rateLimitDb } from "@/lib/rate-limit-db";
import { timingSafeEqual } from "node:crypto";

const schema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(200),
});

// First-run only: refuses once any admin already exists, so this can't be
// used to mint additional admins later.
export async function POST(req: Request) {
  // Bootstrap is disabled unless an operator sets a shared secret. An admin
  // already exists in production, so leaving this unconfigured is correct.
  const token = process.env.ADMIN_SETUP_TOKEN;
  const supplied = req.headers.get("x-setup-token") ?? "";
  if (
    !token ||
    supplied.length !== token.length ||
    !timingSafeEqual(Buffer.from(supplied), Buffer.from(token))
  ) {
    return NextResponse.json({ error: "Not available" }, { status: 403 });
  }

  // Shared, serverless-safe throttle (the previous in-memory one reset per
  // instance and trusted spoofable x-forwarded-for).
  const throttle = await rateLimitDb(`admin-setup:${clientIp(req)}`, {
    windowMs: 60 * 60 * 1000,
    max: 10,
  });
  if (!throttle.allowed) {
    return NextResponse.json(
      { error: "Too many attempts — try again later." },
      { status: 429 },
    );
  }

  const supabase = createAdminClient();

  const { count } = await supabase
    .from("user_roles")
    .select("user_id", { count: "exact", head: true })
    .eq("role", "admin");

  if ((count ?? 0) > 0) {
    return NextResponse.json(
      { error: "An admin account already exists." },
      { status: 403 },
    );
  }

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { email, password } = parsed.data;

  const { data: created, error: createError } =
    await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

  if (createError || !created.user) {
    return NextResponse.json(
      { error: createError?.message ?? "Could not create account." },
      { status: 400 },
    );
  }

  const { error: roleError } = await supabase
    .from("user_roles")
    .insert({ user_id: created.user.id, role: "admin" });

  if (roleError) {
    await supabase.auth.admin.deleteUser(created.user.id);
    return NextResponse.json(
      { error: "Could not finish admin setup." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
