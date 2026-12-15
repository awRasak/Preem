import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";

const listSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  platform: z.enum(["spotify", "apple_music", "boomplay", "audiomack", "other"]).optional(),
  genre: z.string().trim().min(1).max(60).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const decideSchema = z.object({
  curatorId: z.string().uuid(),
  status: z.enum(["approved", "rejected"]),
  adminNotes: z.string().trim().max(500).optional().nullable(),
  rateKobo: z.number().int().positive().optional(),
});

// Admin lists curators with optional filters. Pending curators need review
// before artists can book them.
export async function GET(req: Request) {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const raw = Object.fromEntries(new URL(req.url).searchParams.entries());
  const parsed = listSchema.safeParse({
    ...raw,
    limit: raw.limit || undefined,
    offset: raw.offset || undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid filters." }, { status: 400 });
  }
  const { status, platform, genre, limit, offset } = parsed.data;

  const admin = createAdminClient();
  let query = admin.from("curators").select("*", { count: "exact" });

  if (status) query = query.eq("status", status);
  if (platform) query = query.eq("platform", platform);
  if (genre) query = query.ilike("genre", `%${genre}%`);

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    curators: data ?? [],
    total: count ?? 0,
    offset,
    limit,
  });
}

// Admin approves or rejects a curator. Approved curators appear in the
// artist marketplace; rejected ones do not.
export async function PATCH(req: Request) {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, decideSchema);
  if (!parsed.ok) return parsed.response;
  const { curatorId, status, adminNotes, rateKobo } = parsed.data;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("curators")
    .update({
      status,
      admin_notes: adminNotes ?? null,
      ...(rateKobo !== undefined ? { rate_kobo: rateKobo } : {}),
      reviewed_by: adminUser.id,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", curatorId)
    .select("id, name, status")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Curator not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, curator: data });
}
