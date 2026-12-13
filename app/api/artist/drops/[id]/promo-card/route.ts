import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { renderPromoCard } from "@/lib/promo-card";
import { dropPath, isUuid, slugify } from "@/lib/slug";

export const runtime = "nodejs";

// Story card for one of the signed-in artist's own releases.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const admin = createAdminClient();
  const { data: drop } = await admin
    .from("drops")
    .select("id, title, artwork_path, artist_id, artist:artists!drops_artist_id_fkey(stage_name)")
    .eq("id", id)
    .eq("artist_id", user.id)
    .maybeSingle();
  if (!drop) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const artist = (Array.isArray(drop.artist) ? drop.artist[0] : drop.artist) as {
    stage_name: string;
  } | null;
  if (!drop.artwork_path) {
    return NextResponse.json({ error: "Add cover artwork to this release first." }, { status: 400 });
  }

  const res = await fetch(drop.artwork_path, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    return NextResponse.json({ error: "Could not load the cover artwork." }, { status: 502 });
  }
  const artwork = new Uint8Array(await res.arrayBuffer());

  const origin = process.env.NEXT_PUBLIC_APP_URL ?? "https://preem.ng";
  const png = await renderPromoCard({
    artwork,
    title: drop.title,
    artistName: artist?.stage_name ?? "",
    url: `${origin}${dropPath(artist?.stage_name, drop.title)}`,
  });

  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="${slugify(drop.title) || "release"}-story.png"`,
      "Cache-Control": "private, no-store",
    },
  });
}
