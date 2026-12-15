import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const listSchema = z.object({
  platform: z.enum(["spotify", "apple_music", "boomplay", "audiomack", "other"]).optional(),
  genre: z.string().trim().min(1).max(60).optional(),
  minFollowers: z.coerce.number().int().min(0).optional(),
});

function queryParams(req: Request): Record<string, string> {
  return Object.fromEntries(new URL(req.url).searchParams.entries());
}

// Artist browses approved curators available for placement. Read-only.
export async function GET(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = listSchema.safeParse({
    ...queryParams(req),
    minFollowers: queryParams(req).minFollowers || undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid filters." }, { status: 400 });
  }
  const { platform, genre, minFollowers } = parsed.data;

  // Approved curators are publicly readable; use the server client so the
  // artist's own session isn't needed for the read.
  const admin = createAdminClient();
  let query = admin.from("curators").select("*").eq("status", "approved");

  if (platform) query = query.eq("platform", platform);
  if (genre) query = query.ilike("genre", `%${genre}%`);
  if (minFollowers !== undefined) query = query.gte("followers_count", minFollowers);

  const { data, error } = await query.order("followers_count", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ curators: data ?? [] });
}
