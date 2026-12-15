"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function GiftShoutoutButton({ giftId }: { giftId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/gifts/${giftId}/shoutout`, { method: "POST" });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "Could not send.");
      return;
    }
    router.refresh();
  }

  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={send}
        disabled={busy}
        className="rounded-lg border border-line-strong px-2.5 py-1 text-[11px] font-bold text-muted transition-colors hover:text-paper disabled:opacity-50"
      >
        {busy ? "Sending…" : "Send now"}
      </button>
      {error && <span className="text-[11px] text-[#ff4d6d]">{error}</span>}
    </span>
  );
}
