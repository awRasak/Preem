"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { formatNaira } from "@/lib/format";
import { TrackPlayButton } from "./TrackPlayButton";

export type AdminSong = {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  releaseType: string;
  status: string;
  minPriceKobo: number;
  salesCount: number;
  createdAt: string;
  tracks: { id: string; number: number; title: string }[];
  distributionStatus?: string | null;
  distributionStreetDate?: string | null;
};

const PAGE_SIZE = 20;

function DistributionBadge({ status, streetDate }: { status: string | null; streetDate: string | null }) {
  if (!status || status === "not_submitted") {
    return <span className="text-[11px] text-muted">—</span>;
  }
  const cfg: Record<string, { label: string; className: string }> = {
    live: { label: "Live", className: "bg-[#34d399]/12 text-[#7ee7bd]" },
    paid: { label: "Sent to stores", className: "bg-[#8ab4f8]/12 text-[#8ab4f8]" },
    submitted: { label: "In review", className: "bg-[#ffd166]/12 text-[#ffd166]" },
    scheduled: { label: "Processing", className: "bg-[#ffd166]/12 text-[#ffd166]" },
    rejected: { label: "Needs fixes", className: "bg-[#ff4d6d]/12 text-[#ff4d6d]" },
    failed: { label: "Failed", className: "bg-[#ff4d6d]/12 text-[#ff4d6d]" },
  };
  const c = cfg[status] ?? { label: status, className: "bg-surface-2 text-muted" };
  return (
    <div className="flex flex-col gap-0.5">
      <span className={`inline-flex w-fit rounded-full px-2 py-0.5 text-[10px] font-bold ${c.className}`}>
        {c.label}
      </span>
      {streetDate && status === "live" && (
        <span className="text-[10px] text-muted">{streetDate}</span>
      )}
    </div>
  );
}

export function SongsTable({ songs }: { songs: AdminSong[] }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "streaming" | "processing" | "failed">("all");

  const filtered = useMemo(() => {
    let list = songs;
    if (filter === "streaming") list = list.filter((s) => s.distributionStatus === "live");
    else if (filter === "processing")
      list = list.filter((s) => ["submitted", "scheduled", "paid"].includes(s.distributionStatus ?? ""));
    else if (filter === "failed")
      list = list.filter((s) => ["rejected", "failed"].includes(s.distributionStatus ?? ""));
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.artistName.toLowerCase().includes(q) ||
        s.status.toLowerCase().includes(q) ||
        s.releaseType.toLowerCase().includes(q),
    );
  }, [songs, query, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page_ = Math.min(page, totalPages);
  const pageItems = filtered.slice((page_ - 1) * PAGE_SIZE, page_ * PAGE_SIZE);

  function handleQueryChange(value: string) {
    setQuery(value);
    setPage(1);
  }

  const tabs = [
    { id: "all" as const, label: "All" },
    { id: "streaming" as const, label: "On streaming" },
    { id: "processing" as const, label: "Processing" },
    { id: "failed" as const, label: "Failed / Needs fixes" },
  ];

  return (
    <div>
      <div className="mb-4 flex gap-2 border-b border-line">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => { setFilter(t.id); setPage(1); }}
            className={`border-b-2 px-3 py-2 text-xs font-bold transition-colors ${
              filter === t.id
                ? "border-accent text-paper"
                : "border-transparent text-muted hover:text-paper"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <input
        type="text"
        value={query}
        onChange={(e) => handleQueryChange(e.target.value)}
        placeholder="Search by song, artist, status, or type"
        className="mb-4 w-full rounded-lg border border-input-border bg-surface-2 px-3 py-2.5 text-base text-paper placeholder:text-muted focus:border-accent"
      />

      {pageItems.length === 0 ? (
        <p className="text-sm text-muted">No matching songs.</p>
      ) : (
        <div className="overflow-x-auto"><table className="w-full">
          <thead>
            <tr className="border-b-2 border-line-strong text-left text-[10.5px] uppercase text-muted">
              <th className="pb-2 pr-4 font-bold">Song</th>
              <th className="pb-2 pr-4 font-bold">Artist</th>
              <th className="pb-2 pr-4 font-bold">Status</th>
              <th className="pb-2 pr-4 font-bold">Price</th>
              <th className="pb-2 pr-4 font-bold">Sales</th>
              <th className="pb-2 pr-4 font-bold">Streaming</th>
              <th className="pb-2 font-bold">Manage</th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((s) => (
              <tr key={s.id} className="border-b border-line text-sm last:border-none">
                <td className="py-2.5 pr-4">
                  <Link href={`/drop/${s.id}`} className="font-medium hover:underline">
                    {s.title}
                  </Link>
                  <div className="text-xs capitalize text-muted">{s.releaseType}</div>
                  {s.tracks.length > 0 && (
                    <div className="mt-1">
                      <button
                        type="button"
                        onClick={() => setExpandedId((cur) => (cur === s.id ? null : s.id))}
                        aria-expanded={expandedId === s.id}
                        className="text-[11px] font-bold text-muted underline hover:text-paper"
                      >
                        {expandedId === s.id
                          ? "Hide tracks"
                          : `${s.tracks.length} track${s.tracks.length === 1 ? "" : "s"} · listen`}
                      </button>
                      {expandedId === s.id && (
                        <div className="mt-2 space-y-2">
                          {s.tracks.map((t) => (
                            <div key={t.id} className="flex items-center gap-2">
                              <TrackPlayButton trackId={t.id} title={t.title} />
                              <span className="min-w-0 truncate text-xs">
                                <span className="font-bold text-muted">{t.number}.</span> {t.title}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </td>
                <td className="py-2.5 pr-4">
                  <Link href={`/artist/${s.artistId}`} className="text-muted hover:underline">
                    {s.artistName}
                  </Link>
                </td>
                <td className="py-2.5 pr-4">
                  <Badge status={s.status === "published" ? "live" : s.status === "archived" ? "closed" : "pending"}>
                    {s.status}
                  </Badge>
                </td>
                <td className="py-2.5 pr-4 font-mono">{formatNaira(s.minPriceKobo)}</td>
                <td className="py-2.5 pr-4 font-mono">{s.salesCount}</td>
                <td className="py-2.5 pr-4">
                  <DistributionBadge status={s.distributionStatus ?? null} streetDate={s.distributionStreetDate ?? null} />
                </td>
                <td className="py-2.5">
                  <Link
                    href={`/admin/songs/${s.id}`}
                    className="rounded-full border border-line-strong px-3 py-1.5 text-xs font-bold text-muted transition-colors hover:bg-surface-2 hover:text-paper"
                  >
                    Manage
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-4">
          <span className="text-xs text-muted">
            Page {page_} of {totalPages} · {filtered.length} result{filtered.length === 1 ? "" : "s"}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="!px-4 !py-1.5 text-xs"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page_ === 1}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              className="!px-4 !py-1.5 text-xs"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page_ === totalPages}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
