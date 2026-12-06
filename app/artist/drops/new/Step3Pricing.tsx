"use client";

import { useEffect, useState } from "react";
import { Field, Input } from "@/components/Field";
import { DateTimePicker } from "@/components/DateTimePicker";
import { SplitSheetEditor } from "@/components/SplitSheetEditor";
import { formatNaira } from "@/lib/format";
import { MIN_CHECKOUT_KOBO } from "@/lib/minimum-price";
import type { WizardState } from "./types";

export function Step3Pricing({
  state,
  onChange,
  owner,
}: {
  state: WizardState;
  onChange: (patch: Partial<WizardState>) => void;
  // Singles skip Step 2, so their sheet lives here. Bundles edit sheets
  // per track back on Step 2 -- owner null hides this block entirely.
  owner?: { id: string; stageName: string } | null;
}) {
  const isExclusive = state.dropType === "exclusive";
  const isSingle = state.releaseType === "single";
  const hasSplit =
    (state.singleSplitArtists?.length ?? 0) > 0 || (state.singleSplitInvites?.length ?? 0) > 0;
  const [splitOpen, setSplitOpen] = useState(hasSplit);
  const [autoOpened, setAutoOpened] = useState(false);

  function maybeAutoOpen(next: Partial<WizardState>) {
    if (autoOpened || hasSplit || splitOpen) return;
    const nextPrice = next.minPriceNaira ?? state.minPriceNaira;
    const nextExclusive = next.dropType ? next.dropType === "exclusive" : isExclusive;
    const nextDate = next.releaseDate ?? state.releaseDate;
    const minKobo = Math.round((Number(nextPrice) || 0) * 100);
    const ready = minKobo >= MIN_CHECKOUT_KOBO && (nextExclusive || Boolean(nextDate));
    if (ready) {
      setSplitOpen(true);
      setAutoOpened(true);
    }
  }

  function patch(p: Partial<WizardState>) {
    maybeAutoOpen(p);
    onChange(p);
  }

  return (
    <div>
      <p className="mb-4 text-xs text-muted">
        Every Preem drop is pay-what-you-want — fans can pay more, but never less than
        the minimum you set here.
      </p>
      <Field label="Minimum Price (₦)">
        <Input
          required
          type="number"
          min={MIN_CHECKOUT_KOBO / 100}
          value={state.minPriceNaira}
          onChange={(e) => onChange({ minPriceNaira: e.target.value })}
          placeholder="800"
        />
        <p className="mt-1.5 text-[11px] text-muted">
          Payment rails won&apos;t process anything under{" "}
          {formatNaira(MIN_CHECKOUT_KOBO)} — set at least that.
        </p>
      </Field>

      <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface px-3.5 py-3">
        <input
          type="checkbox"
          checked={isExclusive}
          onChange={(e) =>
            onChange({ dropType: e.target.checked ? "exclusive" : "early-access" })
          }
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
        />
        <span>
          <span className="block text-sm font-bold text-paper">
            Make this exclusive to Preem
          </span>
          <span className="mt-0.5 block text-[11px] text-muted">
            Keep this drop only on Preem — it won&apos;t be released anywhere else.
          </span>
        </span>
      </label>

      {!isExclusive && (
        <Field label="Public release date">
          <DateTimePicker
            mode="date"
            value={state.releaseDate}
            onChange={(releaseDate) => onChange({ releaseDate })}
            min={new Date().toISOString().slice(0, 10)}
          />
          <p className="mt-1.5 text-[11px] text-muted">
            When you plan to release this elsewhere. Preem stays exclusive to this drop until then.
          </p>
        </Field>
      )}

      {/* Only early-access drops carry a release date, and only they can be
          opened for pre-save -- exclusive drops go straight to market. */}
      {!isExclusive && (
        <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface px-3.5 py-3">
          <input
            type="checkbox"
            checked={state.presaveEnabled}
            onChange={(e) => onChange({ presaveEnabled: e.target.checked })}
            className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
          />
          <span>
            <span className="block text-sm font-bold text-paper">
              Start a pre-save page
            </span>
            <span className="mt-0.5 block text-[11px] text-muted">
              Fans see this drop as &quot;coming soon&quot;, leave their number, and get pinged
              the day it goes live. Skip unless you&apos;re teasing an upcoming release.
            </span>
          </span>
        </label>
      )}

      {isSingle && owner && (
        <div className="mt-2">
          <SplitSheetEditor
            owner={owner}
            splits={state.singleSplitArtists ?? []}
            invites={state.singleSplitInvites ?? []}
            onChange={(singleSplitArtists, singleSplitInvites) =>
              onChange({ singleSplitArtists, singleSplitInvites })
            }
            collapsible
            open={splitOpen}
            onOpenChange={setSplitOpen}
          />
        </div>
      )}

      <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface px-3.5 py-3">
        <input
          type="checkbox"
          checked={state.distributeOnRelease}
          onChange={(e) => onChange({ distributeOnRelease: e.target.checked })}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
        />
        <span>
          <span className="block text-sm font-bold text-paper">
            Send to streaming on release
          </span>
          <span className="mt-0.5 block text-[11px] text-muted">
            Pushed to Spotify, Apple Music, Boomplay and more with the street
            date set to your window end. Submits automatically once your drop
            is eligible — earn it with sales, or unlock it from the drop page.
          </span>
        </span>
      </label>
    </div>
  );
}
