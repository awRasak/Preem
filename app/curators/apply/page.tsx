"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Field, Input, Textarea } from "@/components/Field";

type FormData = {
  name: string;
  email: string;
  whatsapp: string;
  instagram: string;
  playlist_name: string;
  playlist_url: string;
  platform: string;
  genre: string;
  followers_count: string;
  bio: string;
  rate_naira: string;
};

const PLATFORMS = [
  { value: "spotify", label: "Spotify" },
  { value: "apple_music", label: "Apple Music" },
  { value: "boomplay", label: "Boomplay" },
  { value: "audiomack", label: "Audiomack" },
  { value: "other", label: "Other" },
];

export default function CuratorApplyPage() {
  const [state, setState] = useState<FormData>({
    name: "",
    email: "",
    whatsapp: "",
    instagram: "",
    playlist_name: "",
    playlist_url: "",
    platform: "spotify",
    genre: "Afrobeats",
    followers_count: "",
    bio: "",
    rate_naira: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/curators/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...state,
          followers_count: Number(state.followers_count) || 0,
          rate_naira: Number(state.rate_naira),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error || "Could not submit application.");
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Could not submit application. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="mx-auto w-full max-w-md flex-1 px-5 py-8 sm:px-8">
        <div className="rounded-xl border border-line bg-surface p-8 text-center">
          <h2 className="text-xl font-bold">Application received</h2>
          <p className="mt-3 text-xs text-muted">
            An admin will review your playlist before it appears in the
            Preem curator marketplace. You&apos;ll hear back at{' '}
            <span className="font-medium">{state.email}</span>.
          </p>
          <Button onClick={() => location.reload()} className="mt-6">
            Apply again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md flex-1 px-5 py-8 sm:px-8">
      <h1 className="mb-2 text-xl font-bold">Apply as a curator</h1>
      <p className="mb-6 text-sm text-muted">
        Submit your playlist for review. Approved curators appear in the
        Preem marketplace where artists can book placement campaigns.
      </p>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
          <p className="text-sm text-red-400">{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Your name">
          <Input
            required
            value={state.name}
            onChange={(e) => setState({ ...state, name: e.target.value })}
            placeholder="Adaeze Okafor"
          />
        </Field>

        <Field label="Email">
          <Input
            required
            type="email"
            value={state.email}
            onChange={(e) => setState({ ...state, email: e.target.value })}
            placeholder="adaeze@example.com"
          />
        </Field>

        <Field label="Playlist name">
          <Input
            required
            value={state.playlist_name}
            onChange={(e) => setState({ ...state, playlist_name: e.target.value })}
            placeholder="Naija Street Pop"
          />
        </Field>

        <Field label="Playlist URL">
          <Input
            required
            type="url"
            value={state.playlist_url}
            onChange={(e) => setState({ ...state, playlist_url: e.target.value })}
            placeholder="https://open.spotify.com/playlist/..."
          />
        </Field>

        <Field label="Platform">
          <select
            required
            value={state.platform}
            onChange={(e) => setState({ ...state, platform: e.target.value })}
            className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
          >
            {PLATFORMS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Genre">
          <Input
            required
            value={state.genre}
            onChange={(e) => setState({ ...state, genre: e.target.value })}
            placeholder="Afrobeats"
          />
        </Field>

        <Field label="Follower count">
          <Input
            required
            type="number"
            min="0"
            value={state.followers_count}
            onChange={(e) => setState({ ...state, followers_count: e.target.value })}
            placeholder="15000"
          />
        </Field>

        <Field label="Your rate per placement (₦)">
          <Input
            required
            type="number"
            min="1"
            value={state.rate_naira}
            onChange={(e) => setState({ ...state, rate_naira: e.target.value })}
            placeholder="10000"
          />
          <p className="mt-1.5 text-[11px] text-muted">
            What you want for one placement. Artists pay this plus Preem&apos;s 20% markup, and you receive the full rate.
          </p>
        </Field>

        <Field label="WhatsApp (optional)">
          <Input
            value={state.whatsapp}
            onChange={(e) => setState({ ...state, whatsapp: e.target.value })}
            placeholder="+234 801 234 5678"
          />
        </Field>

        <Field label="Instagram (optional)">
          <Input
            value={state.instagram}
            onChange={(e) => setState({ ...state, instagram: e.target.value })}
            placeholder="@adaeze"
          />
        </Field>

        <Field label="Bio (optional)">
          <Textarea
            rows={3}
            value={state.bio}
            onChange={(e) => setState({ ...state, bio: e.target.value })}
            placeholder="Tell artists about your playlist and audience."
          />
        </Field>

        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? "Submitting…" : "Submit application"}
        </Button>
      </form>
    </div>
  );
}
