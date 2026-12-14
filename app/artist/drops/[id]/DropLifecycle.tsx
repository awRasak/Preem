"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/Button";
import { ConfirmDialog } from "@/components/ConfirmDialog";

type Props = {
  dropId: string;
  dropTitle: string;
  status: string;
  hasSales: boolean;
  isExclusive: boolean;
};

export function DropLifecycle({ dropId, dropTitle, status, hasSales, isExclusive }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ action: string; title: string; description: string; confirmLabel: string } | null>(null);

  async function runAction(action: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/artist/drops/${dropId}/lifecycle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Could not update the drop.");
      setConfirm(null);
      if (action === "delete") {
        router.push("/artist/drops");
      } else {
        router.refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }

  function ask(action: "unpublish" | "archive" | "restore" | "delete") {
    const configs = {
      unpublish: {
        action,
        title: "Unpublish drop?",
        description: `Unpublish "${dropTitle}"? It will go back to draft and be hidden from your public page. Buyers who already purchased keep their access.`,
        confirmLabel: "Unpublish",
      },
      archive: {
        action,
        title: "Archive drop?",
        description: `Archive "${dropTitle}"? It will be hidden from your public page and your active list, but all data is kept. You can restore it anytime.`,
        confirmLabel: "Archive",
      },
      restore: {
        action,
        title: "Restore drop?",
        description: `Restore "${dropTitle}" to draft? You can then publish it again if you like.`,
        confirmLabel: "Restore",
      },
      delete: {
        action,
        title: "Delete release?",
        description: hasSales
          ? `This drop has sales, so it can't be deleted — that would erase purchase history and revoke buyers' access. Archive it instead.`
          : `Permanently delete "${dropTitle}"? This cannot be undone.`,
        confirmLabel: hasSales ? "Archive instead" : "Delete",
      },
    };
    const cfg = configs[action];
    if (action === "delete" && hasSales) {
      // Route to archive instead of showing a delete confirmation.
      setConfirm({ ...cfg, action: "archive" });
      return;
    }
    setConfirm(cfg);
  }

  return (
    <div className="mb-8 rounded-xl border border-line p-4">
      <h3 className="mb-3 text-sm font-bold">Drop management</h3>
      <p className="mb-3 text-xs text-muted">
        Current status: <span className="font-bold text-paper">{status}</span>
        {isExclusive && " · Exclusive"}
      </p>
      {error && <p className="mb-3 text-sm text-[#ff4d6d]">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {status === "published" && (
          <Button variant="outline" className="!px-3 !py-1.5 text-xs" onClick={() => ask("unpublish")} disabled={busy}>
            Unpublish
          </Button>
        )}
        {(status === "published" || status === "draft") && (
          <Button variant="outline" className="!px-3 !py-1.5 text-xs" onClick={() => ask("archive")} disabled={busy}>
            Archive
          </Button>
        )}
        {status === "archived" && (
          <Button variant="outline" className="!px-3 !py-1.5 text-xs" onClick={() => ask("restore")} disabled={busy}>
            Restore to draft
          </Button>
        )}
        <Button variant="outline" className="!px-3 !py-1.5 text-xs text-[#ff4d6d]" onClick={() => ask("delete")} disabled={busy}>
          Delete
        </Button>
        <Link
          href="/artist/drops"
          className="inline-flex items-center rounded-full px-3 py-1.5 text-xs font-bold text-muted hover:text-paper"
        >
          Back to drops
        </Link>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ""}
        description={confirm?.description ?? ""}
        confirmLabel={busy ? "Working…" : (confirm?.confirmLabel ?? "Confirm")}
        onConfirm={() => confirm && runAction(confirm.action)}
        onCancel={() => !busy && setConfirm(null)}
        loading={busy}
      />
    </div>
  );
}
