"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { Spinner } from "@/components/Loader";
import { Badge } from "@/components/Badge";

export function SupportRequestRow({
  id,
  fanPhone,
  fanEmail,
  dropTitle,
  message,
  createdAt,
  resolved = false,
}: {
  id: string;
  fanPhone: string;
  fanEmail: string | null;
  dropTitle: string | null;
  message: string;
  createdAt: string;
  resolved?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolve() {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/admin/support/${id}`, { method: "PATCH" });
    setLoading(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "Could not resolve.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="border-b border-line py-4 last:border-none">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-bold">
          {fanPhone}
          {fanEmail && <span className="font-normal text-muted"> · {fanEmail}</span>}
        </div>
        <div className="text-[11px] text-muted">
          Support ·{" "}
          {new Date(createdAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </div>
      </div>
      {dropTitle && <div className="mb-1.5 text-xs font-bold text-accent">{dropTitle}</div>}
      <p className="mb-3 text-sm text-muted">{message}</p>
      {resolved ? (
        <Badge status="closed">Resolved</Badge>
      ) : (
        <Button
          variant="outline"
          disabled={loading}
          onClick={resolve}
          className="!px-3 !py-1.5 text-xs"
        >
          {loading ? (
            <span className="inline-flex items-center gap-2">
              <Spinner size="xs" /> Resolving…
            </span>
          ) : (
            "Mark resolved"
          )}
        </Button>
      )}
    </div>
  );
}
