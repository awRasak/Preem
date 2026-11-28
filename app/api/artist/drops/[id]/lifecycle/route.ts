import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteDropGuarded, setDropStatus } from "@/lib/drop-lifecycle";

// Artist lifecycle actions: unpublish (published->draft), archive,
// restore (archived->draft), and guarded delete. All scoped to the
// signed-in artist's own drop.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authorized" }, { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => null) as { action?: string } | null;
  const action = body?.action;
  if (!action || !["unpublish", "archive", "restore", "delete"].includes(action)) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: drop } = await admin
    .from("drops")
    .select("id, artist_id, status")
    .eq("id", id)
    .maybeSingle();
  if (!drop || drop.artist_id !== user.id) {
    return NextResponse.json({ error: "Drop not found" }, { status: 404 });
  }

  if (action === "delete") {
    const result = await deleteDropGuarded(admin, id);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, status: "deleted" });
  }

  const target = action === "unpublish" ? "draft" : action === "archive" ? "archived" : "draft";
  const result = await setDropStatus(admin, id, target);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, status: result.status });
}
