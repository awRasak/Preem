import type { SupabaseClient } from "@supabase/supabase-js";

export type DropLifecycleResult =
  | { ok: true; status: string }
  | { ok: false; error: string; status: number };

// Hard-delete a drop with a safety guard: only allowed when there are ZERO
// purchase rows. Because purchases.drop_id is ON DELETE CASCADE, deleting a
// drop with sales would erase purchase history and revoke buyers' access.
// Callers should force archive instead when this returns locked.
export async function deleteDropGuarded(
  admin: SupabaseClient,
  dropId: string,
): Promise<DropLifecycleResult> {
  const { count, error: countErr } = await admin
    .from("purchases")
    .select("id", { count: "exact", head: true })
    .eq("drop_id", dropId);
  if (countErr) return { ok: false, error: "Could not check drop sales.", status: 500 };
  if ((count ?? 0) > 0) {
    return {
      ok: false,
      error: "This drop has sales and can't be deleted — archive it instead to keep buyers' access.",
      status: 409,
    };
  }

  // Remove storage objects before the DB row cascades them away.
  const { data: tracks } = await admin
    .from("drop_tracks")
    .select("audio_file_path")
    .eq("drop_id", dropId);
  const audioPaths = (tracks ?? [])
    .map((t) => t.audio_file_path)
    .filter((p): p is string => Boolean(p));
  if (audioPaths.length > 0) {
    await admin.storage.from("audio").remove(audioPaths);
  }

  const { data: drop } = await admin
    .from("drops")
    .select("artwork_path")
    .eq("id", dropId)
    .maybeSingle();
  if (drop?.artwork_path) {
    // artwork_path is a full public URL; extract the storage path after /artwork/.
    const marker = "/artwork/";
    const idx = drop.artwork_path.indexOf(marker);
    if (idx >= 0) {
      const artPath = drop.artwork_path.slice(idx + marker.length).split("?")[0];
      await admin.storage.from("artwork").remove([artPath]);
    }
  }

  const { error } = await admin.from("drops").delete().eq("id", dropId);
  if (error) return { ok: false, error: "Could not delete the drop.", status: 500 };
  return { ok: true, status: "deleted" };
}

// Apply a status transition with the appropriate archived_at bookkeeping.
export async function setDropStatus(
  admin: SupabaseClient,
  dropId: string,
  target: "draft" | "published" | "archived",
): Promise<DropLifecycleResult> {
  const { error } = await admin
    .from("drops")
    .update({
      status: target,
      archived_at: target === "archived" ? new Date().toISOString() : null,
      ...(target === "published" ? { presave_enabled: false } : {}),
    })
    .eq("id", dropId);
  if (error) return { ok: false, error: "Could not update the drop.", status: 500 };
  return { ok: true, status: target };
}
