"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Field, Input } from "@/components/Field";
import { Button } from "@/components/Button";
import { Switch } from "@/components/Switch";

export function PlatformSettingsForm({
  dropCommissionBps,
  giftCommissionBps,
  merchCommissionBps,
  showCommissionBps,
  paystackEnabled,
  monipayEnabled,
  squadEnabled,
  ngnPerUsd,
  rightsHolderName,
}: {
  dropCommissionBps: number;
  giftCommissionBps: number;
  merchCommissionBps: number;
  showCommissionBps: number;
  paystackEnabled: boolean;
  monipayEnabled: boolean;
  squadEnabled: boolean;
  ngnPerUsd: number;
  rightsHolderName: string;
}) {
  const router = useRouter();
  const [dropPercent, setDropPercent] = useState(String(dropCommissionBps / 100));
  const [giftPercent, setGiftPercent] = useState(String(giftCommissionBps / 100));
  const [merchPercent, setMerchPercent] = useState(String(merchCommissionBps / 100));
  const [showPercent, setShowPercent] = useState(String(showCommissionBps / 100));
  const [paystackOn, setPaystackOn] = useState(paystackEnabled);
  const [monipayOn, setMonipayOn] = useState(monipayEnabled);
  const [squadOn, setSquadOn] = useState(squadEnabled);
  const [usdRate, setUsdRate] = useState(String(ngnPerUsd));
  const [rightsHolder, setRightsHolder] = useState(rightsHolderName);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    if (!paystackOn && !monipayOn && !squadOn) {
      setError("At least one payment gateway must stay on.");
      return;
    }
    setLoading(true);
    const res = await fetch("/api/admin/platform-settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dropCommissionBps: Math.round(Number(dropPercent) * 100),
        giftCommissionBps: Math.round(Number(giftPercent) * 100),
        merchCommissionBps: Math.round(Number(merchPercent) * 100),
        showCommissionBps: Math.round(Number(showPercent) * 100),
        paystackEnabled: paystackOn,
        monipayEnabled: monipayOn,
        squadEnabled: squadOn,
        ngnPerUsd: Math.max(1, Math.round(Number(usdRate) || 0)),
        rightsHolderName: rightsHolder.trim(),
      }),
    });
    setLoading(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Could not save.");
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="mb-1 text-sm font-bold">Commissions</h2>
          <p className="mb-4 text-xs text-muted">
            Platform&apos;s cut of each transaction. Artists keep the rest. Applies to
            every drop purchase and gift going forward — doesn&apos;t change past payouts.
          </p>
          <Field label="Drop purchase commission (%)">
            <Input
              required
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={dropPercent}
              onChange={(e) => setDropPercent(e.target.value)}
            />
          </Field>
          <Field label="Gift commission (%)">
            <Input
              required
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={giftPercent}
              onChange={(e) => setGiftPercent(e.target.value)}
            />
          </Field>
          <Field label="Merch commission (%)">
            <Input
              required
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={merchPercent}
              onChange={(e) => setMerchPercent(e.target.value)}
            />
          </Field>
          <Field label="Show ticket commission (%)">
            <Input
              required
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={showPercent}
              onChange={(e) => setShowPercent(e.target.value)}
            />
          </Field>
        </section>

        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="mb-1 text-sm font-bold">Checkout payment methods</h2>
          <p className="mb-4 text-xs text-muted">
            Which rails fans can pay through at checkout.
          </p>
          <div className="mb-2">
            <Switch checked={squadOn} onChange={setSquadOn} label="Squad — international" />
          </div>
          <div className="mb-2">
            <Switch checked={monipayOn} onChange={setMonipayOn} label="Monipay — Nigeria" />
          </div>
          <div>
            <Switch checked={paystackOn} onChange={setPaystackOn} label="Paystack — fallback" />
          </div>
        </section>

        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="mb-1 text-sm font-bold">Dollar display rate</h2>
          <p className="mb-4 text-xs text-muted">
            Naira per $1, shown next to naira prices at checkout so diaspora fans
            see a familiar number. Display only — charging stays in naira.
            Auto-refreshed daily to 5 naira below the market rate; a manual edit
            here lasts until the next refresh.
          </p>
          <Field label="₦ per $1">
            <Input
              required
              type="number"
              min={1}
              step="1"
              value={usdRate}
              onChange={(e) => setUsdRate(e.target.value)}
            />
          </Field>
        </section>

      </div>

      <div className="mt-4 flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={loading}>
          {loading ? (
            "…"
          ) : saved ? (
            <span className="flex items-center gap-1.5">
              Saved <Check className="h-3.5 w-3.5" />
            </span>
          ) : (
            "Save"
          )}
        </Button>
        <Field label="Rights holder legal name (C Line / P Line)">
          <Input
            value={rightsHolder}
            onChange={(e) => setRightsHolder(e.target.value)}
            placeholder="e.g. Preem Media Ltd"
            maxLength={200}
          />
          <p className="mt-1 text-[11px] text-muted">
            Full registered legal name of the rights owner — never a stage or brand name.
          </p>
        </Field>
        {error && <p className="text-sm text-[#ff4d6d]">{error}</p>}
      </div>
    </form>
  );
}
