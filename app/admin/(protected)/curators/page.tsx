import { createAdminClient } from "@/lib/supabase/admin";
import { SectionTabs } from "@/components/SectionTabs";
import { curatorPlatformLabel } from "@/lib/curator-marketplace";
import { formatNaira } from "@/lib/format";
import { DecideCurator, PlacementActions } from "./CuratorActions";

const STATUS_TABS = [
  { key: "pending", label: "Pending review" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
] as const;

const VIEWS = [
  { key: "applications", label: "Applications" },
  { key: "placements", label: "Placements" },
] as const;

export const revalidate = 0;

export default async function AdminCuratorsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; status?: string }>;
}) {
  const { view: rawView, status: rawStatus } = await searchParams;
  const view = rawView === "placements" ? "placements" : "applications";
  const admin = createAdminClient();

  if (view === "placements") {
    const { data: campaigns } = await admin
      .from("curator_campaigns")
      .select(
        "id, fee_kobo, curator_rate_kobo, status, payment_status, payout_status, payout_reference, streams_delivered, placement_proof_url, created_at, curators(name, playlist_name), artists!curator_campaigns_artist_id_fkey(stage_name), drops!curator_campaigns_drop_id_fkey(title)",
      )
      .order("created_at", { ascending: false })
      .limit(200);

    const rows = (campaigns ?? []).map((c) => {
      const curator = Array.isArray(c.curators) ? c.curators[0] : c.curators;
      const artist = Array.isArray(c.artists) ? c.artists[0] : c.artists;
      const drop = Array.isArray(c.drops) ? c.drops[0] : c.drops;
      return {
        ...c,
        curatorName: curator?.name ?? "Unknown curator",
        playlistName: curator?.playlist_name ?? "",
        artistName: artist?.stage_name ?? "Unknown artist",
        dropTitle: drop?.title ?? "",
      };
    });

    return (
      <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-8">
        <h1 className="mb-1 text-xl font-bold">Curators</h1>
        <SectionTabs
          label="Curator sections"
          activeKey={view}
          tabs={VIEWS.map((v) => ({ key: v.key, label: v.label, href: `/admin/curators?view=${v.key}` }))}
          className="mb-6"
        />

        {rows.length === 0 ? (
          <p className="text-sm text-muted">No placements booked yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b-2 border-line-strong text-[10.5px] uppercase text-muted">
                  <th className="pb-2 pr-4 font-bold">Artist · release</th>
                  <th className="pb-2 pr-4 font-bold">Curator · playlist</th>
                  <th className="pb-2 pr-4 font-bold">Artist paid</th>
                  <th className="pb-2 pr-4 font-bold">Curator gets</th>
                  <th className="pb-2 pr-4 font-bold">Status</th>
                  <th className="pb-2 pr-4 font-bold">Payout</th>
                  <th className="pb-2 pr-4 font-bold">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b border-line align-top last:border-none">
                    <td className="py-3 pr-4">
                      <div className="font-medium">{c.artistName}</div>
                      <div className="text-xs text-muted">{c.dropTitle}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-medium">{c.curatorName}</div>
                      <div className="text-xs text-muted">{c.playlistName}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">
                      {formatNaira(c.fee_kobo)}
                      <div className="text-[10px] text-muted">{c.payment_status}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">
                      {c.curator_rate_kobo ? formatNaira(c.curator_rate_kobo) : "—"}
                    </td>
                    <td className="py-3 pr-4 text-xs">{c.status}</td>
                    <td className="py-3 pr-4 text-xs">
                      {c.payout_status}
                      {c.payout_reference && (
                        <div className="text-[10px] text-muted">ref {c.payout_reference}</div>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <PlacementActions
                        campaignId={c.id}
                        status={c.status}
                        paymentStatus={c.payment_status}
                        payoutStatus={c.payout_status}
                      />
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

  const status = STATUS_TABS.find((t) => t.key === rawStatus)?.key ?? "pending";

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

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-5 py-8 sm:px-8">
      <h1 className="mb-1 text-xl font-bold">Curators</h1>
      <p className="mb-6 text-xs text-muted">
        Approve or reject each application before artists can book placements.
      </p>

      <SectionTabs
        label="Curator sections"
        activeKey={view}
        tabs={VIEWS.map((v) => ({ key: v.key, label: v.label, href: `/admin/curators?view=${v.key}` }))}
        className="mb-4"
      />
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

      {(curators ?? []).length === 0 ? (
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
                <th className="pb-2 pr-4 font-bold">Rate</th>
                <th className="pb-2 pr-4 font-bold">Action</th>
              </tr>
            </thead>
            <tbody>
              {(curators ?? []).map((c) => (
                <tr key={c.id} className="border-b border-line align-top last:border-none">
                  <td className="py-3 pr-4">
                    <div className="font-mono font-medium">{c.name}</div>
                    <div className="text-xs text-muted">{c.email}</div>
                    {c.whatsapp && <div className="text-xs text-muted">WhatsApp: {c.whatsapp}</div>}
                    {c.instagram && <div className="text-xs text-muted">IG: {c.instagram}</div>}
                  </td>
                  <td className="py-3 pr-4">
                    <div className="max-w-[180px] truncate font-medium">{c.playlist_name}</div>
                    <a
                      href={c.playlist_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-accent underline underline-offset-2"
                    >
                      Open playlist
                    </a>
                    <div className="mt-1 text-xs text-muted">{c.bio ? c.bio.slice(0, 80) : "No bio"}</div>
                  </td>
                  <td className="py-3 pr-4 font-mono text-xs">{curatorPlatformLabel(c.platform)}</td>
                  <td className="py-3 pr-4 font-mono text-xs">{c.genre}</td>
                  <td className="py-3 pr-4 font-mono text-xs">{c.followers_count.toLocaleString("en-NG")}</td>
                  <td className="py-3 pr-4 font-mono text-xs">
                    {c.rate_kobo ? formatNaira(c.rate_kobo) : "Not set"}
                  </td>
                  <td className="py-3 pr-4">
                    {c.status === "pending" ? (
                      <DecideCurator curatorId={c.id} />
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
