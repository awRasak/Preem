"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { artworkFallback } from "@/lib/placeholder";
import { formatShowDate } from "@/lib/format";

type MarqueeDrop = {
  id: string;
  title: string;
  artistName: string | null;
  image: string | null;
  featured: boolean;
};

type MarqueeShow = {
  id: string;
  title: string;
  artistName: string | null;
  image: string | null;
  startAt: string;
  featured: boolean;
};

const PAGE_SIZE = 24;

function ids(items: { id: string; featured: boolean }[]) {
  return items.filter((i) => i.featured).map((i) => i.id).sort().join(",");
}

export function MarqueeManager() {
  const [drops, setDrops] = useState<MarqueeDrop[]>([]);
  const [shows, setShows] = useState<MarqueeShow[]>([]);
  const [savedDropIds, setSavedDropIds] = useState("");
  const [savedShowIds, setSavedShowIds] = useState("");
  const [dropPage, setDropPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/marquee", { cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Could not load marquee.");
      const nextDrops = (body.drops ?? []) as MarqueeDrop[];
      const nextShows = (body.shows ?? []) as MarqueeShow[];
      setDrops(nextDrops);
      setShows(nextShows);
      setSavedDropIds(ids(nextDrops));
      setSavedShowIds(ids(nextShows));
      setDropPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load marquee.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  const dirty = ids(drops) !== savedDropIds || ids(shows) !== savedShowIds;

  function toggle(kind: "drop" | "show", id: string, featured: boolean) {
    setNotice(null);
    setError(null);
    const update = <T extends { id: string; featured: boolean }>(list: T[]) =>
      list.map((x) => (x.id === id ? { ...x, featured } : x));
    if (kind === "drop") setDrops((d) => update(d));
    else setShows((s) => update(s));
  }

  async function save() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/marquee", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dropIds: drops.filter((d) => d.featured).map((d) => d.id),
          showIds: shows.filter((s) => s.featured).map((s) => s.id),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Could not save marquee.");
      setSavedDropIds(ids(drops));
      setSavedShowIds(ids(shows));
      setNotice("Marquee saved. Featured picks will override the homepage auto-fill.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save marquee.");
    } finally {
      setSaving(false);
    }
  }

  const featuredDropCount = drops.filter((d) => d.featured).length;
  const featuredShowCount = shows.filter((s) => s.featured).length;
  const featuredCount = featuredDropCount + featuredShowCount;

  const totalDropPages = Math.max(1, Math.ceil(drops.length / PAGE_SIZE));
  const safeDropPage = Math.min(dropPage, totalDropPages);
  const pageDrops = useMemo(() => {
    const start = (safeDropPage - 1) * PAGE_SIZE;
    return drops.slice(start, start + PAGE_SIZE);
  }, [drops, safeDropPage]);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Marquee ({featuredCount} featured)</h1>
          <p className="mt-1 max-w-2xl text-xs text-muted">
            Pick the drops and shows for the homepage Explore marquee, then save.
            If you save featured picks, they override the auto-fill. If nothing is
            featured, the homepage shows the latest cover-art drop per artist.
          </p>
        </div>
        <button
          type="button"
          onClick={save}
          disabled={saving || loading || !dirty}
          className="rounded-full bg-accent px-4 py-2 text-xs font-bold text-black disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Saving..." : dirty ? "Save marquee" : "Saved"}
        </button>
      </div>

      {error && <p className="mb-4 text-sm text-[#ff4d6d]">{error}</p>}
      {notice && <p className="mb-4 text-sm text-green-400">{notice}</p>}

      {loading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-2">
          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
                Drops ({featuredDropCount} featured / {drops.length} total)
              </h2>
              <div className="flex items-center gap-2 text-xs text-muted">
                <button
                  type="button"
                  onClick={() => setDropPage((p) => Math.max(1, p - 1))}
                  disabled={safeDropPage === 1}
                  className="rounded border border-line px-2 py-1 disabled:opacity-40"
                >
                  Prev
                </button>
                <span>
                  {safeDropPage} / {totalDropPages}
                </span>
                <button
                  type="button"
                  onClick={() => setDropPage((p) => Math.min(totalDropPages, p + 1))}
                  disabled={safeDropPage === totalDropPages}
                  className="rounded border border-line px-2 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
            {drops.length === 0 ? (
              <p className="text-sm text-muted">No published drops.</p>
            ) : (
              <ul className="space-y-2">
                {pageDrops.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center gap-3 rounded-lg border border-line bg-surface-2 p-2"
                  >
                    <input
                      type="checkbox"
                      checked={d.featured}
                      disabled={!d.image && !d.featured}
                      onChange={(e) => toggle("drop", d.id, e.target.checked)}
                      className="h-4 w-4 accent-[#ff6b39]"
                    />
                    <div className="relative h-10 w-16 flex-shrink-0 overflow-hidden rounded bg-surface">
                      <Image
                        src={d.image || artworkFallback(d.id)}
                        alt={d.title}
                        fill
                        className="object-cover"
                        sizes="64px"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{d.title}</div>
                      <div className="truncate text-xs text-muted">
                        {d.artistName}
                        {!d.image ? " · no cover art" : ""}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
              Shows ({featuredShowCount} featured)
            </h2>
            {shows.length === 0 ? (
              <p className="text-sm text-muted">No upcoming shows.</p>
            ) : (
              <ul className="space-y-2">
                {shows.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center gap-3 rounded-lg border border-line bg-surface-2 p-2"
                  >
                    <input
                      type="checkbox"
                      checked={s.featured}
                      onChange={(e) => toggle("show", s.id, e.target.checked)}
                      className="h-4 w-4 accent-[#ff6b39]"
                    />
                    <div className="relative h-10 w-16 flex-shrink-0 overflow-hidden rounded bg-surface">
                      <Image
                        src={s.image || artworkFallback(s.id)}
                        alt={s.title}
                        fill
                        className="object-cover"
                        sizes="64px"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{s.title}</div>
                      <div className="truncate text-xs text-muted">
                        {s.artistName} · {formatShowDate(s.startAt)}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
