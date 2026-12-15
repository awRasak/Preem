import { createAdminClient } from "@/lib/supabase/admin";
import { Button } from "@/components/Button";
import { SectionTabs } from "@/components/SectionTabs";
import { curatorPlatformLabel } from "@/lib/curator-marketplace";

const STATUS_TABS = [
  { key: "pending", label: "Pending review" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
] as const;

export default async function AdminCuratorsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status: rawStatus } = await searchParams;
  const status = STATUS_TABS.find((t) => t.key === rawStatus)?.key ?? "pending";

  const admin = createAdminClient();

  const [{ data: curators }, statusCounts] = await Promise.all([
    admin
      .from("curators")
      .select("*")
      .eq("status", status)
      .order("created_at", { ascending: false }),
    Promise.all(
      STATUS_TABS.map((t) =>
        admin
          .from("curators")
          .select("id", { count: "exact", head: true })
          .eq("status", t.key)
          .then(({ count }) => [t.key, count ?? 0] as const),
      ),
    ),
  ]);
  const countByStatus = Object.fromEntries(statusCounts);

  const rows = (curators ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    email: c.email,
    whatsapp: c.whatsapp,
    instagram: c.instagram,
    playlist_name: c.playlist_name,
    playlist_url: c.playlist_url,
    platform: c.platform,
    genre: c.genre,
    followers_count: c.followers_count,
    bio: c.bio,
    status: c.status,
    admin_notes: c.admin_notes,
    reviewed_at: c.reviewed_at,
    created_at: c.created_at,
  }));

  async function decideCurator(curatorId: string, nextStatus: "approved" | "rejected") {
    const res = await fetch("/api/admin/curators", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ curatorId, status: nextStatus }),
    });
    if (!res.ok) {
      alert("Could not update curator status.");
      return;
    }
    location.reload();
  }

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-5 py-8 sm:px-8">
      <div className="mb-6 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Curators</h1>
          <p className="mt-1 text-xs text-muted">
            Curators apply to join the marketplace. Approve or reject each
            application before artists can book them for placement.
          </p>
        </div>
        <Button href="/curators/apply" variant="outline">
          Apply as a curator
        </Button>
      </div>

      <SectionTabs
        label="Curator status"
        activeKey={status}
        tabs={STATUS_TABS.map((t) => ({
          key: t.key,
          label: t.label,
          href: `/admin/curators?status=${t.key}`,
          count: countByStatus[t.key] ?? 0,
        }))}
      />

      {rows.length === 0 ? (
        <p className="mt-6 text-sm text-muted">No curators in this list.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b-2 border-line-strong text-[10.5px] uppercase text-muted">
                <th className="pb-2 pr-4 font-bold">Curator</th>
                <th className="pb-2 pr-4 font-bold">Playlist</th>
                <th className="pb-2 pr-4 font-bold">Platform</th>
                <th className="pb-2 pr-4 font-bold">Genre</th>
                <th className="pb-2 pr-4 font-bold">Followers</th>
                <th className="pb-2 pr-4 font-bold">Status</th>
                <th className="pb-2 pr-4 font-bold">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr
                  key={c.id}
                  className="border-b border-line last:border-none hover:bg-surface-2/50"
                >
                  <td className="py-3 pr-4">
                    <div className="font-mono font-medium">{c.name}</div>
                    <div className="text-xs text-muted">{c.email}</div>
                    {c.whatsapp && (
                      <div className="text-xs text-muted">
                        WhatsApp: {c.whatsapp}
                      </div>
                    )}
                    {c.instagram && (
                      <div className="text-xs text-muted">
                        IG: {c.instagram}
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <div className="font-medium truncate max-w-[160px]">
                      {c.playlist_name}
                    </div>
                    <a
                      href={c.playlist_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-accent underline underline-offset-2"
                    >
                      Open playlist
                    </a>
                    <div className="mt-1 text-xs text-muted">
                      {c.bio ? c.bio.slice(0, 80) : "No bio"}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-xs font-mono">
                    {curatorPlatformLabel(c.platform)}
                  </td>
                  <td className="py-3 pr-4 text-xs font-mono">{c.genre}</td>
                  <td className="py-3 pr-4 text-xs font-mono">
                    {c.followers_count.toLocaleString("en-NG")}
                  </td>
                  <td className="py-3 pr-4">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        c.status === "pending"
                          ? "bg-surface-2 text-muted"
                          : c.status === "approved"
                            ? "bg-green-500/20 text-green-400"
                            : "bg-red-500/20 text-red-400"
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="py-3 pr-4">
                    {c.status === "pending" ? (
                      <div className="flex items-end gap-2">
                        <Button
                          variant="outline"
                          className="!px-3 !py-1.5 text-xs"
                          onClick={() => decideCurator(c.id, "approved")}
                        >
                          Approve
                        </Button>
                        <Button
                          variant="outline"
                          className="!px-3 !py-1.5 text-xs"
                          onClick={() => decideCurator(c.id, "rejected")}
                        >
                          Reject
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-muted">
                        {c.reviewed_at && new Date(c.reviewed_at).toLocaleDateString("en-NG")}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

    </div>
  );
}
