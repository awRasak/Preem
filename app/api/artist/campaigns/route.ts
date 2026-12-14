import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";
import { validateCampaignInput } from "@/lib/promotion";

const schema = z.object({
  dropId: z.string().uuid(),
  budgetNaira: z.number(),
  durationDays: z.number(),
  headline: z.string().max(500),
});

// Saves a paid promotion draft. Nothing is charged here: funds are only taken
// when a campaign launches.
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;

  const checked = validateCampaignInput({
    budgetNaira: parsed.data.budgetNaira,
    durationDays: parsed.data.durationDays,
    headline: parsed.data.headline,
  });
  if (!checked.ok) {
    return NextResponse.json({ error: checked.error }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: drop } = await admin
    .from("drops")
    .select("id")
    .eq("id", parsed.data.dropId)
    .eq("artist_id", user.id)
    .eq("status", "published")
    .maybeSingle();
  if (!drop) {
    return NextResponse.json({ error: "Pick one of your published releases." }, { status: 404 });
  }

  const { data: campaign, error } = await admin
    .from("promotion_campaigns")
    .insert({
      artist_id: user.id,
      drop_id: drop.id,
      budget_kobo: checked.budgetKobo,
      duration_days: checked.durationDays,
      headline: checked.headline,
    })
    .select("id")
    .single();
  if (error || !campaign) {
    return NextResponse.json({ error: "Could not save the campaign." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: campaign.id });
}
