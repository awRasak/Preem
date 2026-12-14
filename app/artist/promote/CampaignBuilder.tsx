"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { formatNaira } from "@/lib/format";
import {
  HEADLINE_MAX_LENGTH,
  MAX_CAMPAIGN_BUDGET_NAIRA,
  MAX_CAMPAIGN_DAYS,
  MIN_CAMPAIGN_BUDGET_NAIRA,
  MIN_CAMPAIGN_DAYS,
} from "@/lib/promotion";

export type ReleaseOption = { id: string; title: string; defaultHeadline: string };
export type CampaignRow = {
  id: string;
  title: string;
  budgetKobo: number;
  durationDays: number;
  status: string;
  headline: string;
};

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  launched: "Running",
  paused: "Paused",
  ended: "Ended",
};

const inputClass =
  "w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper placeholder:text-muted focus:border-accent";

export function CampaignBuilder({
  releases,
  campaigns,
}: {
  releases: ReleaseOption[];
  campaigns: CampaignRow[];
}) {
  const router = useRouter();
  const [dropId, setDropId] = useState(releases[0]?.id ?? "");
  const [budgetNaira, setBudgetNaira] = useState(String(MIN_CAMPAIGN_BUDGET_NAIRA));
  const [durationDays, setDurationDays] = useState("7");
  const [headline, setHeadline] = useState(() => releases[0]?.defaultHeadline ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function pickRelease(id: string) {
    setDropId(id);
    setHeadline(releases.find((r) => r.id === id)?.defaultHeadline ?? "");
  }

  async function saveDraft() {
    setError(null);
    setSaving(true);
    const res = await fetch("/api/artist/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dropId,
        budgetNaira: Number(budgetNaira),
        durationDays: Number(durationDays),
        headline,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "Could not save the campaign.");
      return;
    }
    router.refresh();
  }

  if (releases.length === 0) {
    return (
      <p className="text-sm text-muted">
        Publish a release first. Paid promotion runs on your published releases.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-line bg-surface p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] font-bold text-muted">Release</span>
            <select
              value={dropId}
              onChange={(e) => pickRelease(e.target.value)}
              className={inputClass}
            >
              {releases.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold text-muted">
              Budget (₦)
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={MIN_CAMPAIGN_BUDGET_NAIRA}
              max={MAX_CAMPAIGN_BUDGET_NAIRA}
              step={500}
              value={budgetNaira}
              onChange={(e) => setBudgetNaira(e.target.value)}
              className={inputClass}
            />
            <span className="mt-1 block text-[11px] text-muted">
              ₦{MIN_CAMPAIGN_BUDGET_NAIRA.toLocaleString("en-NG")} to ₦
              {MAX_CAMPAIGN_BUDGET_NAIRA.toLocaleString("en-NG")}
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold text-muted">Run for (days)</span>
            <input
              type="number"
              inputMode="numeric"
              min={MIN_CAMPAIGN_DAYS}
              max={MAX_CAMPAIGN_DAYS}
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              className={inputClass}
            />
            <span className="mt-1 block text-[11px] text-muted">
              {MIN_CAMPAIGN_DAYS} to {MAX_CAMPAIGN_DAYS} days
            </span>
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] font-bold text-muted">
              Ad headline
            </span>
            <input
              type="text"
              value={headline}
              maxLength={HEADLINE_MAX_LENGTH}
              onChange={(e) => setHeadline(e.target.value)}
              className={inputClass}
            />
          </label>
        </div>
        <div className="mt-4 rounded-lg bg-surface-2 p-3 text-xs text-muted">
          <p className="font-bold text-paper">Where it runs</p>
          <p className="mt-1">
            Facebook and Instagram, shown to people in Nigeria. The ad uses your
            story card and links to your release on Preem.
          </p>
          <p className="mt-2">
            Paid from your Preem wallet when the campaign launches. Saving a draft
            charges nothing.
          </p>
        </div>
        {error && <p className="mt-3 text-sm text-[#ff4d6d]">{error}</p>}
        <div className="mt-4 flex justify-end">
          <Button onClick={saveDraft} disabled={saving}>
            {saving ? "Saving…" : "Save campaign draft"}
          </Button>
        </div>
      </div>

      {campaigns.length > 0 && (
        <ul className="space-y-3">
          {campaigns.map((c) => (
            <li key={c.id} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{c.title}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {formatNaira(c.budgetKobo)} · {c.durationDays} day
                    {c.durationDays === 1 ? "" : "s"} · {STATUS_LABEL[c.status] ?? c.status}
                  </p>
                  <p className="mt-1 truncate text-xs text-muted">&ldquo;{c.headline}&rdquo;</p>
                </div>
                <button
                  type="button"
                  disabled
                  className="rounded-lg border border-line-strong px-3 py-2 text-xs font-bold text-muted disabled:opacity-60"
                >
                  Launch · Coming soon
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
