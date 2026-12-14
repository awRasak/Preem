"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Spinner } from "@/components/Loader";

export function DeleteDropButton({
  dropId,
}: {
  dropId: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/artist/drops/${dropId}/lifecycle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete" }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Could not delete.");
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        disabled={loading}
        className="rounded-full border border-line-strong px-3 py-1.5 text-xs text-muted transition-colors hover:text-paper disabled:opacity-50"
      >
        {loading ? (
          <span className="inline-flex items-center gap-1.5">
            <Spinner size="xs" /> Deleting…
          </span>
        ) : (
          "Delete"
        )}
      </button>
      {error && <p className="mt-1 text-xs text-[#ff4d6d]">{error}</p>}
      <ConfirmDialog
        open={open}
        title="Delete release?"
        description="Delete this release? Releases with sales can't be deleted (use Archive instead) so buyers keep access. This cannot be undone."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => !loading && setOpen(false)}
        loading={loading}
      />
    </>
  );
}
