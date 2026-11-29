"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Button } from "@/components/Button";
import { Spinner } from "@/components/Loader";
import { Field, Input, Textarea } from "@/components/Field";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { artworkFallback } from "@/lib/placeholder";
import { GENRES } from "@/lib/genres";

type Props = {
  dropId: string;
  initial: {
    title: string;
    description: string;
    status: string;
    genre: string;
    minPriceNaira: string;
    isExclusive: boolean;
    artworkPath: string | null;
  };
  artistName: string;
  salesCount: number;
  tracks: { id: string; number: number; title: string; hasAudio: boolean }[];
};

export function AdminDropForm({ dropId, initial, artistName, salesCount, tracks }: Props) {
  const router = useRouter();
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [genre, setGenre] = useState(initial.genre);
  const [minPrice, setMinPrice] = useState(initial.minPriceNaira);
  const [isExclusive, setIsExclusive] = useState(initial.isExclusive);
  const [status, setStatus] = useState(initial.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [confirm, setConfirm] = useState<{ action: string; title: string; description: string; confirmLabel: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await fetch(`/api/admin/drops/${dropId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description: description || null,
          genre,
          minPriceNaira: Number(minPrice) || 1,
          isExclusive,
          status,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Could not save drop.");
      setSuccess(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  function ask(action: "status" | "delete") {
    if (action === "status") {
      const next: string = status === "archived" ? "draft" : status === "published" ? "draft" : "published";
      const labels: Record<string, string> = { draft: "Draft", published: "Published", archived: "Archived" };
      setConfirm({
        action: `status:${next}`,
        title: `Change status to ${labels[next]}?`,
        description: `This will change the drop's status from "${status}" to "${next}". ${
          next === "archived" ? "Archived drops are hidden publicly but data is kept." : ""
        } ${next === "draft" ? "Buyers who already purchased keep their access." : ""}`,
        confirmLabel: `Set ${labels[next]}`,
      });
      return;
    }
    const canDelete = salesCount === 0;
    setConfirm({
      action: "delete",
      title: "Delete drop?",
      description: canDelete
        ? `Permanently delete "${title}"? This cannot be undone.`
        : `This drop has ${salesCount} sale(s). It can't be deleted — that would erase purchase history and revoke buyer access. Archive it instead.`,
      confirmLabel: canDelete ? "Delete" : "Archive instead",
    });
  }

  async function runConfirmed() {
    if (!confirm) return;
    setSaving(true);
    setError(null);
    try {
      if (confirm.action === "delete" && salesCount === 0) {
        const res = await fetch(`/api/admin/drops/${dropId}`, { method: "DELETE" });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error ?? "Could not delete drop.");
        router.push("/admin/songs");
        return;
      }
      const target = confirm.action === "delete" ? "archived" : confirm.action.split(":")[1];
      const res = await fetch(`/api/admin/drops/${dropId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: target }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Could not update drop.");
      setConfirm(null);
      setStatus(target);
      setSuccess(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setSaving(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="mb-6 flex items-center gap-4 rounded-xl border border-line p-4">
        <div className="relative h-16 w-16 flex-shrink-0 overflow-hidden rounded-lg bg-surface-2">
          <Image
            src={initial.artworkPath || artworkFallback(dropId)}
            alt={title}
            fill
            className="object-cover"
            sizes="64px"
          />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold">{artistName}</p>
          <p className="text-xs text-muted">
            Status: <span className="font-bold text-paper">{status}</span> · {tracks.length} track(s) · {salesCount} sale(s)
          </p>
        </div>
      </div>

      <form onSubmit={save} className="grid gap-3">
        <Field label="Title">
          <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Description">
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Genre">
            <select
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface-2 px-3.5 py-2.5 text-base text-paper focus:border-line-strong focus:outline-none"
            >
              {GENRES.map((g) => (
                <option key={g.value} value={g.value}>{g.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Minimum price (₦)">
            <Input type="number" min="1" step="100" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isExclusive} onChange={(e) => setIsExclusive(e.target.checked)} className="accent-accent" />
          Exclusive (no public release date)
        </label>

        {error && <p className="text-sm text-[#ff4d6d]">{error}</p>}
        {success && <p className="text-sm text-[#34d399]">Saved.</p>}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? (<span className="inline-flex items-center gap-2"><Spinner size="xs" tone="current" /> Saving…</span>) : "Save changes"}
          </Button>
          <Button type="button" variant="outline" onClick={() => ask("status")} disabled={saving}>
            Change status
          </Button>
          <Button type="button" variant="outline" className="text-[#ff4d6d]" onClick={() => ask("delete")} disabled={saving}>
            {salesCount > 0 ? "Delete / Archive" : "Delete"}
          </Button>
        </div>
      </form>

      <div className="mt-8">
        <h2 className="mb-3 text-lg font-bold">Tracks</h2>
        <div className="divide-y divide-line rounded-xl border border-line">
          {tracks.map((t) => (
            <div key={t.id} className="flex items-center justify-between p-3 text-sm">
              <span className="min-w-0 truncate"><span className="font-bold text-muted">{t.number}.</span> {t.title}</span>
              <span className="text-xs text-muted">{t.hasAudio ? "audio ✓" : "no audio"}</span>
            </div>
          ))}
          {tracks.length === 0 && <p className="p-4 text-sm text-muted">No tracks.</p>}
        </div>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ""}
        description={confirm?.description ?? ""}
        confirmLabel={saving ? "Working…" : (confirm?.confirmLabel ?? "Confirm")}
        onConfirm={runConfirmed}
        onCancel={() => !saving && setConfirm(null)}
        loading={saving}
      />
    </>
  );
}
