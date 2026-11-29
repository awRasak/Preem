"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";

export function ArtistApprovalRow({
  id,
  stageName,
  profileLink,
}: {
  id: string;
  stageName: string;
  profileLink: string | null;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setStatus(status: "approved" | "rejected") {
    if (!window.confirm(`${status === "approved" ? "Approve" : "Reject"} ${stageName}?`)) return;
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/admin/artists/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setLoading(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "Could not update.");
      return;
    }
    router.refresh();
  }

  return (
    <tr className="border-b border-line last:border-none">
      <td className="py-3 pr-4 text-sm">{stageName}</td>
      <td className="py-3 pr-4 text-sm text-muted">
        {profileLink && (
          <a
            href={profileLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block max-w-[22rem] truncate align-bottom underline"
            title={profileLink}
          >
            {profileLink}
          </a>
        )}
      </td>
      <td className="flex flex-col items-end gap-1 py-3">
        {error && <span className="text-xs text-[#ff4d6d]">{error}</span>}
        <div className="flex gap-2">
        <Button
          variant="outline"
          disabled={loading}
          onClick={() => setStatus("rejected")}
          className="!px-3 !py-1.5 text-xs"
        >
          Reject
        </Button>
        <Button
          variant="primary"
          disabled={loading}
          onClick={() => setStatus("approved")}
          className="!px-3 !py-1.5 text-xs"
        >
          Approve
        </Button>
        </div>
      </td>
    </tr>
  );
}
