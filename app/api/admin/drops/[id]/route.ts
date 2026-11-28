import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";
import { deleteDropGuarded, setDropStatus } from "@/lib/drop-lifecycle";

const patchSchema = z.object({
  status: z.enum(["draft", "published", "archived"]).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  minPriceNaira: z.number().positive().optional(),
  genre: z.string().trim().min(1).optional(),
  isExclusive: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const adminUser = await requireAdmin();
  if (!adminUser) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const { id } = await params;
  const parsed = await parseBody(req, patchSchema);
  if (!parsed.ok) return parsed.response;
  const supabase = createAdminClient();

  const { data: drop } = await supabase
    .from("drops")
    .select("id, status")
    .eq("id", id)
    .maybeSingle();
  if (!drop) return NextResponse.json({ error: "Drop not found" }, { status: 404 });

  const body = parsed.data;

  // Status transition uses shared helper for archived_at bookkeeping.
  if (body.status && body.status !== drop.status) {
    const r = await setDropStatus(supabase, id, body.status);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  }

  // Other metadata fields.
  const update: Record<string, unknown> = {};
  if (body.title) update.title = body.title;
  if (body.description !== undefined) update.description = body.description;
  if (body.minPriceNaira) update.min_price_kobo = Math.round(body.minPriceNaira * 100);
  if (body.genre) update.genre = body.genre;
  if (body.isExclusive !== undefined) update.is_exclusive = body.isExclusive;

  if (Object.keys(update).length > 0) {
    const { error } = await supabase.from("drops").update(update).eq("id", id);
    if (error) return NextResponse.json({ error: "Could not update drop." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const adminUser = await requireAdmin();
  if (!adminUser) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const { id } = await params;
  const supabase = createAdminClient();
  const result = await deleteDropGuarded(supabase, id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true });
}
