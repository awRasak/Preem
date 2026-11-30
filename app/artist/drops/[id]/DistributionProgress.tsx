"use client";

import { Check } from "lucide-react";

type Props = {
  status: string;
  streetDate: string | null;
  submittedAt: string | null;
  liveAt: string | null;
};

const STAGES = [
  { key: "submitted", label: "Sent to stores", hint: "Your release was delivered to the distributor." },
  { key: "review", label: "In review", hint: "Stores are checking your audio and artwork." },
  { key: "live", label: "Live on streaming", hint: "Available on Spotify, Apple Music, Boomplay and more." },
] as const;

export function DistributionProgress({ status, streetDate, submittedAt, liveAt }: Props) {
  const currentStage =
    status === "live" ? 2 : status === "rejected" || status === "failed" ? 1 : 1;

  const dateFmt = (iso: string) =>
    new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short" });

  return (
    <div className="mt-3 rounded-lg border border-line bg-surface-2/30 p-3.5">
      <p className="mb-3 text-xs font-bold">Where your release is</p>
      <ol className="space-y-2.5">
        {STAGES.map((stage, i) => {
          const done = i < currentStage || (i === 2 && status === "live");
          const active = i === currentStage && status !== "live";
          return (
            <li key={stage.key} className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                  done
                    ? "border-accent bg-accent text-[#1a0d05]"
                    : active
                      ? "border-accent text-accent"
                      : "border-line-strong text-muted"
                }`}
              >
                {done ? <Check className="h-3 w-3" /> : i + 1}
              </span>
              <div className="min-w-0">
                <div className={`text-xs font-bold ${done || active ? "text-paper" : "text-muted"}`}>
                  {stage.label}
                  {i === 1 && active && (
                    <span className="ml-1.5 inline-block h-1.5 w-1.5 motion-safe:animate-pulse rounded-full bg-accent align-middle" />
                  )}
                </div>
                <div className="text-[11px] text-muted">{stage.hint}</div>
                {i === 0 && submittedAt && (
                  <div className="text-[10px] text-muted">Sent {dateFmt(submittedAt)}</div>
                )}
                {i === 2 && liveAt && (
                  <div className="text-[10px] text-muted">Live {dateFmt(liveAt)}</div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 border-t border-line pt-2.5 text-[11px] leading-relaxed text-muted">
        Stores usually finish review in a few days — <span className="text-paper/80">Boomplay can take up to 2 weeks</span>.
        {streetDate && <> Your street date is {streetDate}.</>} We&apos;ll update this page automatically — no need to check back constantly.
      </p>
    </div>
  );
}
