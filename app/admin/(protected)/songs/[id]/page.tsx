import { notFound } from "next/navigation";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminDropForm } from "./AdminDropForm";

export const revalidate = 0;

export default async function AdminDropDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const admin = createAdminClient();

  const { data: drop } = await admin
    .from("drops")
    .select("*, artist:artists!drops_artist_id_fkey(id, stage_name)")
    .eq("id", id)
    .maybeSingle();
  if (!drop) notFound();

  const [{ data: tracks }, { count: salesCount }] = await Promise.all([
    admin
      .from("drop_tracks")
      .select("id, track_number, title, audio_file_path")
      .eq("drop_id", id)
      .order("track_number", { ascending: true }),
    admin
      .from("purchases")
      .select("id", { count: "exact", head: true })
      .eq("drop_id", id)
      .eq("status", "success"),
  ]);

  const artist = Array.isArray(drop.artist) ? drop.artist[0] : drop.artist;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-8 sm:px-8">
      <Link href="/admin/songs" className="mb-4 inline-block text-sm text-muted hover:text-paper">
        ← Songs
      </Link>
      <h1 className="mb-6 text-xl font-bold">Manage drop</h1>
      <AdminDropForm
        dropId={drop.id}
        initial={{
          title: drop.title,
          description: drop.description ?? "",
          status: drop.status,
          genre: drop.genre ?? "other",
          minPriceNaira: String(drop.min_price_kobo / 100),
          isExclusive: Boolean(drop.is_exclusive),
          artworkPath: drop.artwork_path,
        }}
        artistName={artist?.stage_name ?? "Unknown"}
        salesCount={salesCount ?? 0}
        tracks={(tracks ?? []).map((t) => ({
          id: t.id,
          number: t.track_number,
          title: t.title,
          hasAudio: Boolean(t.audio_file_path),
        }))}
      />
    </main>
  );
}
