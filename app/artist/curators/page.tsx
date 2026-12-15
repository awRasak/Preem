import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ArtistShell } from "@/components/ArtistShell";
import { CuratorMarketplace, type MarketplaceDrop } from "./CuratorMarketplace";

export const revalidate = 0;

// Curator marketplace under Promote. Artists browse approved playlist curators
// and record a placement campaign for one of their releases. The fee is paid to
// the curator directly, off-platform; Preem records the agreement.
export default async function ArtistCuratorsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/artist/login");

  const { data: artist } = await supabase
    .from("artists")
    .select("id, stage_name, avatar_url")
    .eq("id", user.id)
    .single();
  if (!artist) redirect("/artist/dashboard");

  const admin = createAdminClient();
  const { data: drops } = await admin
    .from("drops")
    .select("id, title, drop_tracks(id, title, track_number)")
    .eq("artist_id", user.id)
    .eq("status", "published")
    .order("created_at", { ascending: false });

  const marketplaceDrops: MarketplaceDrop[] = (drops ?? []).map((d) => ({
    id: d.id,
    title: d.title,
    tracks: ((d.drop_tracks ?? []) as { id: string; title: string; track_number: number }[])
      .sort((a, b) => a.track_number - b.track_number)
      .map((t) => ({ id: t.id, title: t.title })),
  }));

  return (
    <ArtistShell
      active="curators"
      artistName={artist.stage_name}
      avatarUrl={artist.avatar_url ?? null}
      artistId={user.id}
    >
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-8 sm:px-8">
        <CuratorMarketplace drops={marketplaceDrops} />
      </main>
    </ArtistShell>
  );
}
