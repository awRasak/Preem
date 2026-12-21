"use client";

import { Field, Textarea } from "@/components/Field";
import { GENRES } from "@/lib/genres";
import { AUDIO_ACCEPT, newTrackDraft } from "./types";
import type { ReleaseType, WizardState } from "./types";

const RELEASE_TYPES: { value: ReleaseType; label: string }[] = [
  { value: "single", label: "Single" },
  { value: "ep", label: "EP" },
  { value: "album", label: "Album" },
];

export function Step1ReleaseSetup({
  state,
  onChange,
}: {
  state: WizardState;
  onChange: (patch: Partial<WizardState>) => void;
}) {
  function handleReleaseType(releaseType: ReleaseType) {
    if (releaseType === "single") {
      onChange({ releaseType, tracks: [] });
    } else {
      onChange({ releaseType, singleAudioFile: null });
    }
  }

  function handleTracklistFiles(files: FileList | null) {
    if (!files) return;
    const drafts = Array.from(files).map((file) => {
      const draft = newTrackDraft(file.name.replace(/\.[^/.]+$/, ""));
      draft.file = file;
      return draft;
    });
    onChange({ tracks: [...state.tracks, ...drafts] });
  }

  return (
    <div>
      <Field label="Type of release">
        <div className="flex gap-2">
          {RELEASE_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => handleReleaseType(t.value)}
              className={`flex-1 rounded-full border px-3 py-2 text-xs font-bold ${
                state.releaseType === t.value
                  ? "border-accent bg-surface-2 text-paper"
                  : "border-line text-muted"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Main Genre">
        <select
          value={state.genre}
          onChange={(e) => onChange({ genre: e.target.value as WizardState["genre"] })}
          className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
        >
          {GENRES.map((g) => (
            <option key={g.value} value={g.value}>
              {g.label}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Secondary Genre (optional)">
        <select
          value={state.secondaryGenre}
          onChange={(e) => onChange({ secondaryGenre: e.target.value as WizardState["secondaryGenre"] })}
          className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
        >
          <option value="">None</option>
          {GENRES.map((g) => (
            <option key={g.value} value={g.value}>
              {g.label}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Description (optional)">
        <Textarea
          rows={3}
          value={state.description}
          onChange={(e) => onChange({ description: e.target.value })}
        />
      </Field>

      <Field label="Re-release (optional)">
        <label className="flex items-start gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={state.previouslyReleased}
            onChange={(e) =>
              onChange({
                previouslyReleased: e.target.checked,
                originalReleaseDate: e.target.checked ? state.originalReleaseDate : "",
              })
            }
            className="mt-0.5 h-4 w-4 rounded border-input-border bg-surface text-accent"
          />
          <span>
            This release was previously distributed on another platform and is
            now being re-delivered through Preem.
          </span>
        </label>
        {state.previouslyReleased && (
          <div className="mt-2">
            <span className="mb-1 block text-[11px] font-bold text-muted">
              Original release date
            </span>
            <input
              type="date"
              value={state.originalReleaseDate}
              onChange={(e) => onChange({ originalReleaseDate: e.target.value })}
              className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
            />
          </div>
        )}
      </Field>

      {state.releaseType === "single" ? (
        <Field label="Track file">
          <input
            type="file"
            accept={AUDIO_ACCEPT}
            onChange={(e) => onChange({ singleAudioFile: e.target.files?.[0] ?? null })}
            className="block w-full text-sm text-muted file:mr-3 file:rounded-full file:border-0 file:bg-surface-2 file:px-3 file:py-2 file:text-xs file:font-bold file:text-paper"
          />
          {state.singleAudioFile && (
            <p className="mt-1.5 text-xs text-muted">{state.singleAudioFile.name}</p>
          )}
        </Field>
      ) : (
        <Field label="Tracklist">
          <input
            type="file"
            accept={AUDIO_ACCEPT}
            multiple
            onChange={(e) => handleTracklistFiles(e.target.files)}
            className="block w-full text-sm text-muted file:mr-3 file:rounded-full file:border-0 file:bg-surface-2 file:px-3 file:py-2 file:text-xs file:font-bold file:text-paper"
          />
          <p className="mt-1.5 text-[11px] text-muted">
            MP3 or WAV · select every track — you&apos;ll set titles and prices next.
            {state.tracks.length > 0 && ` ${state.tracks.length} track${state.tracks.length === 1 ? "" : "s"} added.`}
          </p>
        </Field>
      )}
    </div>
  );
}
