import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { z } from "zod";

const schema = z.object({
  ticketCode: z.string().trim().min(1),
});

// Verifies a ticket at the venue door. Only the show's artist (or admin) can
// verify tickets for their show. Returns the ticket details + a scanned_at
// timestamp so the artist can track entry.
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid ticket code" }, { status: 400 });
  }

  const admin = createAdminClient();

  // Look up the ticket by code.
  const { data: ticket } = await admin
    .from("show_tickets")
    .select(
      "id, show_id, fan_name, fan_phone, fan_email, amount_kobo, status, ticket_code, purchased_at, tier_id, shows(id, title, artist_id, venue, city, start_at, artist:artists(stage_name))",
    )
    .eq("ticket_code", parsed.data.ticketCode)
    .single();

  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  const show = Array.isArray(ticket.shows) ? ticket.shows[0] : ticket.shows;
  if (!show) {
    return NextResponse.json({ error: "Show not found" }, { status: 404 });
  }

  // Only the show's artist or an admin can verify.
  const { data: artist } = await admin
    .from("artists")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  const isAdmin = await admin
    .from("admin_users")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle()
    .then((r) => !!r.data);

  if (!isAdmin && show.artist_id !== user.id) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  // Check ticket status.
  if (ticket.status !== "success") {
    return NextResponse.json({
      valid: false,
      reason: ticket.status === "pending" ? "Payment not yet confirmed" : "Ticket not valid",
      ticket: {
        code: ticket.ticket_code,
        fanName: ticket.fan_name,
        showTitle: show.title,
      },
    });
  }

  // Check if already scanned — reject duplicate scans.
  if ((ticket as { scanned_at?: string | null }).scanned_at) {
    return NextResponse.json({
      valid: false,
      reason: "This ticket was already scanned at the venue.",
      ticket: {
        code: ticket.ticket_code,
        fanName: ticket.fan_name,
        showTitle: show.title,
        scannedAt: (ticket as { scanned_at?: string | null }).scanned_at,
      },
    });
  }

  // Mark as scanned.
  await admin
    .from("show_tickets")
    .update({ scanned_at: new Date().toISOString() })
    .eq("id", ticket.id);

  return NextResponse.json({
    valid: true,
    ticket: {
      code: ticket.ticket_code,
      fanName: ticket.fan_name,
      showTitle: show.title,
      venue: show.venue,
      city: show.city,
      showStartAt: show.start_at,
      artistName: (Array.isArray(show.artist) ? show.artist[0]?.stage_name : (show.artist as { stage_name?: string })?.stage_name) ?? "",
      amountKobo: ticket.amount_kobo,
      purchasedAt: ticket.purchased_at,
    },
  });
}
