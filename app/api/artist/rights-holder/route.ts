import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";
import { validateRightsHolderName } from "@/lib/distribution/rights-holder";

const schema = z.object({ rightsHolderName: z.string().max(200) });

// Saves the artist's legal name used for the (C)/(P) line on streaming
// platforms. Scoped to the signed-in artist; the admin client is used because
// the column is not exposed to the artist's own session.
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

  const checked = validateRightsHolderName(parsed.data.rightsHolderName);
  if (!checked.ok) {
    return NextResponse.json({ error: checked.error }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("artists")
    .update({ rights_holder_name: checked.value })
    .eq("id", user.id)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    return NextResponse.json({ error: "Could not save your legal name." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, rightsHolderName: checked.value });
}
