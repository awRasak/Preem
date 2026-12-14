"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { useDialogA11y } from "@/lib/use-dialog-a11y";
import { rowMatchesQuery } from "@/lib/search";

export type AdminArtist = {
  id: string;
  stageName: string;
  approvalStatus: string;
  profileLink: string | null;
  dropCount: number;
  salesCount: number;
  createdAt: string;
};

const PAGE_SIZE = 20;

export function ArtistsTable({ artists }: { artists: AdminArtist[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const dialogRef = useDialogA11y({ open: emailOpen, onClose: () => setEmailOpen(false) });
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailResult, setEmailResult] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return artists;
    return artists.filter((a) =>
      rowMatchesQuery([a.stageName, a.approvalStatus, a.profileLink], q),
    );
  }, [artists, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page_ = Math.min(page, totalPages);
  const pageItems = filtered.slice((page_ - 1) * PAGE_SIZE, page_ * PAGE_SIZE);

  function handleQueryChange(value: string) {
    setQuery(value);
    setPage(1);
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    const ids = pageItems.map((a) => a.id);
    const allSelected = ids.every((id) => selected.has(id));
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) ids.forEach((id) => next.delete(id));
      else ids.forEach((id) => next.add(id));
      return next;
    });
  }

  async function bulkUpdate(status: "approved" | "rejected") {
    if (selected.size === 0) return;
    setBulkBusy(true);
    try {
      const res = await fetch("/api/admin/artists/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [...selected], status }),
      });
      if (res.ok) {
        setSelected(new Set());
        setBulkError(null);
        router.refresh();
      } else {
        const body = await res.json().catch(() => null);
        setBulkError(body?.error ?? "Could not update artists.");
      }
    } finally {
      setBulkBusy(false);
    }
  }

  async function sendBroadcast() {
    if (!emailSubject.trim() || !emailBody.trim()) return;
    setEmailBusy(true);
    setEmailResult(null);
    try {
      const res = await fetch("/api/admin/artists/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: emailSubject, body: emailBody }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok) {
        setEmailResult(`Sent to ${body?.sent ?? 0} of ${body?.total ?? 0} artists.`);
      } else {
        setEmailResult(body?.error ?? "Failed to send.");
      }
    } finally {
      setEmailBusy(false);
    }
  }

  const allPageSelected = pageItems.length > 0 && pageItems.every((a) => selected.has(a.id));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          placeholder="Search by name, status, or profile link"
          className="w-full flex-1 rounded-lg border border-input-border bg-surface-2 px-3 py-2.5 text-base text-paper placeholder:text-muted focus:border-accent sm:max-w-sm"
        />
        <Button
          variant="outline"
          className="!px-4 !py-2 text-xs"
          onClick={() => setEmailOpen(true)}
        >
          Email all artists
        </Button>
      </div>

      {selected.size > 0 && (
        <div className="mb-4 flex flex-col gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <Button
            variant="primary"
            className="!px-3 !py-1 text-xs"
            onClick={() => bulkUpdate("approved")}
            disabled={bulkBusy}
          >
            Approve
          </Button>
          <Button
            variant="outline"
            className="!px-3 !py-1 text-xs"
            onClick={() => bulkUpdate("rejected")}
            disabled={bulkBusy}
          >
            Reject
          </Button>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="text-xs text-muted hover:text-paper"
          >
            Clear
          </button>
          {bulkError && <p className="text-xs text-[#ff4d6d]">{bulkError}</p>}
        </div>
      )}

      {pageItems.length === 0 ? (
        <p className="text-sm text-muted">No matching artists.</p>
      ) : (
        <div className="overflow-x-auto"><table className="w-full">
          <thead>
            <tr className="border-b-2 border-line-strong text-left text-[10.5px] uppercase text-muted">
              <th className="pb-2 pr-2 font-bold">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={toggleSelectAll}
                  aria-label="Select all on page"
                />
              </th>
              <th className="pb-2 pr-4 font-bold">Artist</th>
              <th className="pb-2 pr-4 font-bold">Status</th>
              <th className="pb-2 pr-4 font-bold">Drops</th>
              <th className="pb-2 pr-4 font-bold">Sales</th>
              <th className="pb-2 font-bold">Joined</th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((a) => (
              <tr key={a.id} className="border-b border-line text-sm last:border-none">
                <td className="py-2.5 pr-2">
                  <input
                    type="checkbox"
                    checked={selected.has(a.id)}
                    onChange={() => toggleSelect(a.id)}
                    aria-label={`Select ${a.stageName}`}
                  />
                </td>
                <td className="py-2.5 pr-4">
                  <div className="flex items-center gap-2">
                    <Link href={`/artist/${a.id}`} className="font-medium hover:underline">
                      {a.stageName}
                    </Link>
                    <Link
                      href={`/admin/artists/${a.id}`}
                      className="rounded-full border border-line-strong px-2 py-0.5 text-[11px] text-muted transition-colors hover:bg-surface-2 hover:text-paper"
                    >
                      Edit
                    </Link>
                  </div>
                  {a.profileLink && (
                    <div
                      className="max-w-[22rem] truncate text-xs text-muted"
                      title={a.profileLink}
                    >
                      {a.profileLink}
                    </div>
                  )}
                </td>
                <td className="py-2.5 pr-4">
                  <Badge
                    status={
                      a.approvalStatus === "approved"
                        ? "live"
                        : a.approvalStatus === "pending"
                          ? "pending"
                          : "closed"
                    }
                  >
                    {a.approvalStatus}
                  </Badge>
                </td>
                <td className="py-2.5 pr-4 font-mono">
                  <Link href={`/admin/artists/${a.id}/songs`} className="hover:underline">
                    {a.dropCount}
                  </Link>
                </td>
                <td className="py-2.5 pr-4 font-mono">{a.salesCount}</td>
                <td className="py-2.5 text-xs text-muted">
                  {new Date(a.createdAt).toLocaleDateString("en-NG", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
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

      {emailOpen && (
        <div ref={dialogRef} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-line bg-surface p-6">
            <h2 className="mb-4 text-lg font-bold">Email all artists</h2>
            <div className="mb-3">
              <label className="mb-1 block text-xs font-bold uppercase text-muted">Subject</label>
              <input
                type="text"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-paper"
              />
            </div>
            <div className="mb-4">
              <label className="mb-1 block text-xs font-bold uppercase text-muted">Body</label>
              <textarea
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                rows={8}
                className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-paper"
              />
            </div>
            {emailResult && <p className="mb-3 text-sm text-muted">{emailResult}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEmailOpen(false)} disabled={emailBusy}>
                Close
              </Button>
              <Button variant="primary" onClick={sendBroadcast} disabled={emailBusy}>
                {emailBusy ? "Sending..." : "Send"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
