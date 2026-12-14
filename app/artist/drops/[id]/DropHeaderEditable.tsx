"use client";

import { useState } from "react";
import { ChevronUp, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { dropPath } from "@/lib/slug";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Field, Input, Textarea } from "@/components/Field";
import { DateTimePicker } from "@/components/DateTimePicker";
import { GENRES } from "@/lib/genres";
import { formatNaira, isDropLive } from "@/lib/format";
import { artworkFallback } from "@/lib/placeholder";
import { prepareArtworkFile } from "@/lib/client-image";
import { uploadFileWithProgress } from "@/lib/storage-upload";
import { ProgressBar, Spinner } from "@/components/Loader";
import { OwnerControls } from "./OwnerControls";
import { ShareDropButton } from "./ShareDropButton";
import { TrackAudioChange } from "./TrackAudioChange";
import { LyricsSection } from "@/app/drop/[id]/LyricsSection";
import type { Drop, DropTrack, Genre, TrackChangeRequest } from "@/lib/types";

type EditableTrack = {
  id: string;
  title: string;
  collaborators: string;
  lyrics: string;
  minPriceNaira: string;
};

function tracksToEditable(tracks: DropTrack[]): EditableTrack[] {
  return tracks.map((t) => ({
    id: t.id,
    title: t.title,
    collaborators: t.collaborators ?? "",
    lyrics: t.lyrics ?? "",
    minPriceNaira: String(t.min_price_kobo / 100),
  }));
}

export function DropHeaderEditable({
  drop,
  tracks,
  artistName,
  hasSales,
  pendingRequests,
}: {
  drop: Drop;
  tracks: DropTrack[];
  artistName: string;
  hasSales: boolean;
  pendingRequests: TrackChangeRequest[];
}) {
  const router = useRouter();
  const live = isDropLive(drop.window_end);
  const isBundle = drop.release_type !== "single" && tracks.length > 1;
  const pendingByTrack = new Map(pendingRequests.map((r) => [r.track_id, r]));

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveLabel, setSaveLabel] = useState("Saving changes");
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [artworkFile, setArtworkFile] = useState<File | null>(null);
  const [artworkPreview, setArtworkPreview] = useState<string | null>(null);
  const [title, setTitle] = useState(drop.title);
  const [description, setDescription] = useState(drop.description ?? "");
  const [genre, setGenre] = useState<Genre>(drop.genre);
  const [secondaryGenre, setSecondaryGenre] = useState<Genre | "">(drop.secondary_genre ?? "");
  const [isExclusive, setIsExclusive] = useState(drop.is_exclusive);
  const [releaseDate, setReleaseDate] = useState(
    drop.window_end ? drop.window_end.slice(0, 10) : "",
  );
  const [minPriceNaira, setMinPriceNaira] = useState(String(drop.min_price_kobo / 100));
  const [editTracks, setEditTracks] = useState<EditableTrack[]>(() => tracksToEditable(tracks));

  function startEdit() {
    setArtworkFile(null);
    setArtworkPreview(null);
    setTitle(drop.title);
    setDescription(drop.description ?? "");
    setGenre(drop.genre);
    setSecondaryGenre(drop.secondary_genre ?? "");
    setIsExclusive(drop.is_exclusive);
    setReleaseDate(drop.window_end ? drop.window_end.slice(0, 10) : "");
    setMinPriceNaira(String(drop.min_price_kobo / 100));
    setEditTracks(tracksToEditable(tracks));
    setError(null);
    setEditing(true);
  }

  function patchTrack(id: string, patch: Partial<EditableTrack>) {
    setEditTracks((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function moveTrack(index: number, direction: -1 | 1) {
    setEditTracks((rows) => {
      const next = [...rows];
      const target = index + direction;
      if (target < 0 || target >= next.length) return rows;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function handleArtworkChange(file: File | null) {
    const prepared = file ? await prepareArtworkFile(file) : null;
    setArtworkFile(prepared);
    setArtworkPreview(prepared ? URL.createObjectURL(prepared) : null);
  }

  async function handleSave() {
    setSaving(true);
    setUploadPercent(null);
    setError(null);
    try {
      let artworkPath: string | undefined;
      if (artworkFile) {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) throw new Error("Your session expired — sign in again.");
        setSaveLabel("Uploading artwork");
        setUploadPercent(0);
        const path = await uploadFileWithProgress(
          session.user.id,
          session.access_token,
          "artwork",
          artworkFile,
          "artwork",
          (p) => setUploadPercent(p),
        );
        artworkPath = supabase.storage.from("artwork").getPublicUrl(path).data.publicUrl;
        setUploadPercent(null);
      }
      setSaveLabel("Saving changes");

      // Singles don't get a separate track-title field — the drop title
      // doubles as the track title, same as at creation time.
      const tracksPayload = editTracks.map((t, i) => ({
        id: t.id,
        title: !isBundle && i === 0 ? title : t.title,
        collaborators: t.collaborators || null,
        lyrics: t.lyrics || null,
        minPriceNaira: Number(t.minPriceNaira) || 0,
        trackNumber: i + 1,
      }));

      const res = await fetch(`/api/artist/drops/${drop.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description: description || null,
          genre,
          secondaryGenre: secondaryGenre || null,
          ...(artworkPath ? { artworkPath } : {}),
          minPriceNaira: Number(minPriceNaira) || 0,
          isExclusive,
          releaseDate: releaseDate || null,
          tracks: tracksPayload,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? "Could not save changes.");
      }

      setEditing(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <>
        <div className="relative mb-4 flex items-start gap-4">
          <Button
            variant="outline"
            onClick={startEdit}
            className="absolute right-0 top-0 !px-4 !py-2 text-xs"
          >
            Edit
          </Button>
          <div className="relative h-24 w-24 flex-shrink-0 overflow-hidden rounded-xl bg-surface-2">
            <Image
              src={drop.artwork_path || artworkFallback(drop.id)}
              alt={drop.title}
              fill
              className="object-cover"
              sizes="96px"
            />
          </div>
          <div className="min-w-0 flex-1 pr-20">
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold">{drop.title}</h1>
              {drop.status === "draft" ? (
                <Badge status="pending">Draft</Badge>
              ) : drop.is_exclusive ? (
                <Badge status="exclusive">Exclusive</Badge>
              ) : live ? (
                <Badge status="live">Live</Badge>
              ) : (
                <Badge status="closed">Released</Badge>
              )}
            </div>
            <div className="mb-3 flex items-center gap-2">
              <Badge status="price">Min. Price {formatNaira(drop.min_price_kobo)}</Badge>
              <span className="text-[11px] font-bold uppercase tracking-wide text-muted">
                {drop.release_type} · {tracks.length} track{tracks.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>
        </div>

        {/* Full-width action row: inside the title column above, these pills
            only fit one per line on mobile and stack vertically. */}
        {(drop.status === "published" || (!isBundle && tracks[0])) && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {drop.status === "published" && (
              <ShareDropButton
                dropId={drop.id}
                path={dropPath(artistName, drop.title)}
                title={drop.title}
              />
            )}
            {!isBundle && tracks[0] && (
              <OwnerControls
                trackId={tracks[0].id}
                title={tracks[0].title}
                artistName={artistName}
                artistId={drop.artist_id}
                artworkUrl={drop.artwork_path}
              />
            )}
          </div>
        )}

        {drop.description && (
          <p className="mb-4 text-sm text-muted">{drop.description}</p>
        )}
        {!isBundle && tracks[0]?.collaborators && (
          <p className="mb-2 text-xs text-muted">{tracks[0].collaborators}</p>
        )}
        {!isBundle && tracks[0]?.lyrics && <LyricsSection lyrics={tracks[0].lyrics} />}

        {isBundle && (
          <div className="mb-8">
            <h2 className="mb-3 text-lg font-bold">Tracks</h2>
            <div className="divide-y divide-line rounded-xl border border-line">
              {tracks.map((track) => (
                <div key={track.id} className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {track.track_number}. {track.title}
                      </div>
                      {track.collaborators && (
                        <div className="mt-0.5 truncate text-xs text-muted">{track.collaborators}</div>
                      )}
                    </div>
                    <Badge status="price">Min. {formatNaira(track.min_price_kobo)}</Badge>
                    <OwnerControls
                      trackId={track.id}
                      title={track.title}
                      artistName={artistName}
                      artistId={drop.artist_id}
                      artworkUrl={drop.artwork_path}
                      showDownload={false}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="mb-8">
      <div className="mb-4 flex items-start gap-4">
        <div className="relative h-24 w-24 flex-shrink-0 overflow-hidden rounded-xl bg-surface-2">
          <Image
            src={artworkPreview || drop.artwork_path || artworkFallback(drop.id)}
            alt={drop.title}
            fill
            className="object-cover"
            sizes="96px"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="mb-1.5 text-[11px] font-bold text-muted">Artwork</p>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => handleArtworkChange(e.target.files?.[0] ?? null)}
            className="block w-full text-xs text-muted file:mr-3 file:rounded-full file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-[11px] file:font-bold file:text-paper"
          />
        </div>
      </div>

      <Field label="Title">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>

      <Field label="Description">
        <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Main genre">
          <select
            value={genre}
            onChange={(e) => setGenre(e.target.value as Genre)}
            className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
          >
            {GENRES.map((g) => (
              <option key={g.value} value={g.value}>{g.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Secondary genre">
          <select
            value={secondaryGenre}
            onChange={(e) => setSecondaryGenre(e.target.value as Genre | "")}
            className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
          >
            <option value="">None</option>
            {GENRES.map((g) => (
              <option key={g.value} value={g.value}>{g.label}</option>
            ))}
          </select>
        </Field>
      </div>

      <Field label={hasSales ? "Minimum price (locked — this release has sales)" : "Minimum price (₦)"}>
        <Input
          type="number"
          min={1}
          value={minPriceNaira}
          disabled={hasSales}
          onChange={(e) => setMinPriceNaira(e.target.value)}
          className="disabled:opacity-50"
        />
      </Field>

      <Field label={hasSales ? "Drop type (locked — this release has sales)" : "Drop type"}>
        <div className="flex gap-2">
          {([
            { value: true, label: "Exclusive" },
            { value: false, label: "Early access" },
          ] as const).map((t) => (
            <button
              key={String(t.value)}
              type="button"
              disabled={hasSales}
              onClick={() => setIsExclusive(t.value)}
              className={`flex-1 rounded-full border px-3 py-2 text-xs font-bold disabled:opacity-50 ${
                isExclusive === t.value
                  ? "border-accent bg-surface-2 text-paper"
                  : "border-line text-muted"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </Field>

      {!isExclusive && (
        <Field
          label={
            hasSales ? "Public release date (locked — this release has sales)" : "Public release date"
          }
        >
          <DateTimePicker
            mode="date"
            value={releaseDate}
            onChange={setReleaseDate}
            disabled={hasSales}
          />
        </Field>
      )}

      {isBundle ? (
        <div className="mb-4">
          <p className="mb-2 text-[11px] font-bold text-muted">Tracks</p>
          <div className="divide-y divide-line rounded-xl border border-line">
            {editTracks.map((t, i) => (
              <div key={t.id} className="p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-muted">Track {i + 1}</p>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveTrack(i, -1)}
                      disabled={i === 0}
                      className="rounded p-1 text-muted hover:text-paper disabled:opacity-30"
                      aria-label="Move track up"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveTrack(i, 1)}
                      disabled={i === editTracks.length - 1}
                      className="rounded p-1 text-muted hover:text-paper disabled:opacity-30"
                      aria-label="Move track down"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <Field label="Title">
                  <Input value={t.title} onChange={(e) => patchTrack(t.id, { title: e.target.value })} />
                </Field>
                <Field label="Collaborators">
                  <Input
                    value={t.collaborators}
                    onChange={(e) => patchTrack(t.id, { collaborators: e.target.value })}
                  />
                </Field>
                <Field label="Lyrics">
                  <Textarea
                    rows={2}
                    value={t.lyrics}
                    onChange={(e) => patchTrack(t.id, { lyrics: e.target.value })}
                  />
                </Field>
                <Field label={hasSales ? "Min. price (locked — this track has sales)" : "Min. price (₦)"}>
                  <Input
                    type="number"
                    min={1}
                    value={t.minPriceNaira}
                    disabled={hasSales}
                    onChange={(e) => patchTrack(t.id, { minPriceNaira: e.target.value })}
                    className="disabled:opacity-50"
                  />
                </Field>
                <TrackAudioChange
                  trackId={t.id}
                  trackTitle={t.title || `Track ${i + 1}`}
                  pending={pendingByTrack.get(t.id) ?? null}
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        editTracks[0] && (
          <>
            <Field label="Collaborators">
              <Input
                value={editTracks[0].collaborators}
                onChange={(e) => patchTrack(editTracks[0].id, { collaborators: e.target.value })}
              />
            </Field>
            <Field label="Lyrics">
              <Textarea
                rows={4}
                value={editTracks[0].lyrics}
                onChange={(e) => patchTrack(editTracks[0].id, { lyrics: e.target.value })}
              />
            </Field>
          </>
        )
      )}

      {error && <p className="mb-4 text-sm text-[#ff4d6d]">{error}</p>}

      {saving && (
        <ProgressBar
          label={saveLabel}
          percent={uploadPercent}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={handleSave} disabled={saving} className="!px-5 !py-2.5 text-xs">
          {saving ? (
            <span className="inline-flex items-center gap-2">
              <Spinner size="xs" tone="current" /> Saving…
            </span>
          ) : (
            "Save changes"
          )}
        </Button>
        <Button
          variant="outline"
          onClick={() => setEditing(false)}
          disabled={saving}
          className="!px-5 !py-2.5 text-xs"
        >
          Cancel
        </Button>
        {!isBundle && editTracks[0] && (
          <TrackAudioChange
            trackId={editTracks[0].id}
            trackTitle={title || "Track"}
            pending={pendingByTrack.get(editTracks[0].id) ?? null}
          />
        )}
      </div>
    </div>
  );
}
