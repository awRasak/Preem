import { notFound } from "next/navigation";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { Badge } from "@/components/Badge";
import { formatNaira } from "@/lib/format";

export const revalidate = 0;

export default async function AdminArtistSongsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const admin = createAdminClient();

  const [{ data: artist }, { data: drops }] = await Promise.all([
    admin.from("artists").select("id, stage_name").eq("id", id).maybeSingle(),
    admin
      .from("drops")
      .select("id, title, status, min_price_kobo, created_at")
      .eq("artist_id", id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  if (!artist) notFound();

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8 sm:px-8">
      <Link href={`/admin/artists/${id}`} className="mb-4 inline-block text-sm text-muted hover:text-paper">
        ← {artist.stage_name}
      </Link>
      <h1 className="mb-6 text-xl font-bold">{artist.stage_name}&apos;s songs</h1>
      <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
        {(drops ?? []).map((d) => (
          <div key={d.id} className="flex items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <Link href={`/admin/songs/${d.id}`} className="text-sm font-bold hover:underline">
                {d.title}
              </Link>
              <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                <Badge status={d.status === "published" ? "live" : d.status === "archived" ? "closed" : "pending"}>
                  {d.status}
                </Badge>
                <span>{formatNaira(d.min_price_kobo)}</span>
              </div>
            </div>
            <Link
              href={`/admin/songs/${d.id}`}
              className="rounded-full border border-line-strong px-3 py-1.5 text-xs font-bold text-muted hover:text-paper"
            >
              Manage
            </Link>
          </div>
        ))}
        {(drops ?? []).length === 0 && <p className="p-5 text-sm text-muted">No songs yet.</p>}
      </div>
    </main>
  );
}
