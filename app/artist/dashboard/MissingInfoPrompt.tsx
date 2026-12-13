"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDialogA11y } from "@/lib/use-dialog-a11y";
import { Button } from "@/components/Button";
import { validateRightsHolderName } from "@/lib/distribution/rights-holder";

const DISMISS_KEY = "preem-missing-info-dismissed";

const noop = () => () => {};

export function MissingInfoPrompt({
  initialRightsHolderName,
  blockedReleases,
}: {
  initialRightsHolderName: string | null;
  blockedReleases: { id: string; title: string }[];
}) {
  const router = useRouter();
  const dismissedThisSession = useSyncExternalStore(
    noop,
    () => sessionStorage.getItem(DISMISS_KEY) === "1",
    () => true,
  );
  const [closed, setClosed] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const open =
    !initialRightsHolderName && blockedReleases.length > 0 && !dismissedThisSession && !closed;
  const dialogRef = useDialogA11y({ open, onClose: dismiss });

  function dismiss() {
    sessionStorage.setItem(DISMISS_KEY, "1");
    setClosed(true);
  }

  async function save() {
    const checked = validateRightsHolderName(name);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setSaving(true);
    setError(null);
    const res = await fetch("/api/artist/rights-holder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rightsHolderName: checked.value }),
    });
    setSaving(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "Could not save your legal name.");
      return;
    }
    setClosed(true);
    router.refresh();
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="missing-info-title"
        className="w-full max-w-md rounded-xl border border-line-strong bg-surface p-6 text-left"
      >
        <h2 id="missing-info-title" className="mb-2 text-lg font-bold">
          Add your legal name to distribute
        </h2>
        <p className="mb-4 text-sm leading-relaxed text-muted">
          Streaming platforms print your legal name on the © and ℗ line, so a stage name isn&apos;t enough.
          These releases are waiting for it:
        </p>
        <ul className="mb-4 space-y-1.5 text-sm">
          {blockedReleases.map((r) => (
            <li key={r.id}>
              <Link href={`/artist/drops/${r.id}`} className="text-accent underline">
                {r.title}
              </Link>
            </li>
          ))}
        </ul>
        <label className="block">
          <span className="mb-1 block text-[11px] font-bold text-muted">
            Your full legal name (as on your ID)
          </span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Adaeze Okafor"
            maxLength={100}
            className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper placeholder:text-muted focus:border-accent"
          />
        </label>
        {error && <p className="mt-2 text-sm text-[#ff4d6d]">{error}</p>}
        <div className="mt-6 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={dismiss} disabled={saving}>
            Later
          </Button>
          <Button className="flex-1" onClick={save} disabled={saving || !name.trim()}>
            {saving ? "Saving…" : "Save legal name"}
          </Button>
        </div>
      </div>
    </div>
  );
}
