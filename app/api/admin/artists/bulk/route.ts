import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";

const schema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200),
  status: z.enum(["approved", "rejected", "pending"]),
});

export async function POST(req: Request) {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const { error } = await admin
    .from("artists")
    .update({ approval_status: parsed.data.status })
    .in("id", parsed.data.ids);

  if (error) {
    return NextResponse.json({ error: "Could not update artists." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, count: parsed.data.ids.length });
}
