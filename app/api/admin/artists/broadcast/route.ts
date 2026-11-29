import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";

const schema = z.object({
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
});

export async function POST(req: Request) {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();

  // Collect every artist's email from auth.users (artists.id == auth user id).
  const { data: artistRows } = await admin
    .from("artists")
    .select("id")
    .limit(5000);
  const artistIds = new Set((artistRows ?? []).map((r) => r.id as string));

  const emails: string[] = [];
  let page = 1;
  const perPage = 1000;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) {
      return NextResponse.json({ error: "Could not list users." }, { status: 500 });
    }
    const users = data?.users ?? [];
    for (const u of users) {
      if (artistIds.has(u.id) && u.email) emails.push(u.email);
    }
    if (users.length < perPage) break;
    page++;
    if (page > 20) break;
  }

  if (emails.length === 0) {
    return NextResponse.json({ error: "No artist emails found." }, { status: 400 });
  }

  const { Resend } = await import("resend");
  const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
  if (!resend) {
    return NextResponse.json({ error: "Email not configured (RESEND_API_KEY)." }, { status: 500 });
  }
  const from = process.env.RECEIPT_FROM_EMAIL ?? "Preem <onboarding@resend.dev>";
  const safeBody = parsed.data.body.replace(/\n/g, "<br/>");

  // Batch in chunks of 50 to stay within Resend limits.
  let sent = 0;
  const chunkSize = 50;
  for (let i = 0; i < emails.length; i += chunkSize) {
    const chunk = emails.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map((to) =>
        resend.emails
          .send({ from, to, subject: parsed.data.subject, html: safeBody })
          .then(() => {
            sent++;
          })
          .catch(() => {}),
      ),
    );
  }

  return NextResponse.json({ ok: true, sent, total: emails.length });
}
