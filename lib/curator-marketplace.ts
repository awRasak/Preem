import type { SupabaseClient } from "@supabase/supabase-js";

export type CuratorPlatform =
  | "spotify"
  | "apple_music"
  | "boomplay"
  | "audiomack"
  | "other";

export type CuratorStatus = "pending" | "approved" | "rejected";

export type CampaignStatus =
  | "pending"
  | "active"
  | "completed"
  | "cancelled"
  | "disputed";

export type Curator = {
  id: string;
  name: string;
  email: string;
  whatsapp: string | null;
  instagram: string | null;
  playlist_name: string;
  playlist_url: string;
  platform: CuratorPlatform;
  genre: string;
  followers_count: number;
  bio: string | null;
  status: CuratorStatus;
  admin_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type CuratorCampaign = {
  id: string;
  curator_id: string;
  artist_id: string;
  drop_id: string;
  track_id: string | null;
  fee_kobo: number;
  status: CampaignStatus;
  starts_at: string | null;
  ends_at: string | null;
  streams_delivered: number;
  placement_proof_url: string | null;
  created_at: string;
  updated_at: string;
};

// Curator intake: submitted by a curator who wants to join the marketplace.
// Public endpoint -- rate limited and email-validated, then reviewed by an
// admin before appearing in the artist marketplace.
export type CuratorApplication = {
  name: string;
  email: string;
  whatsapp?: string | null;
  instagram?: string | null;
  playlist_name: string;
  playlist_url: string;
  platform: CuratorPlatform;
  genre: string;
  followers_count: number;
  bio?: string | null;
  rate_naira: number;
};

// Validates a curator application before it is inserted. Keeps bad data out
// of the admin review queue.
export function validateCuratorApplication(
  input: unknown,
): { ok: true; data: CuratorApplication } | { ok: false; error: string } {
  const i = input as Record<string, unknown>;
  const name = String(i.name ?? "").trim();
  const email = String(i.email ?? "").trim();
  const playlistName = String(i.playlist_name ?? "").trim();
  const playlistUrl = String(i.playlist_url ?? "").trim();
  const platform = String(i.platform ?? "");
  const genre = String(i.genre ?? "").trim();
  const followersCount = Number(i.followers_count);
  const bio = i.bio ? String(i.bio).trim() : null;
  const rateNaira = Number(i.rate_naira);

  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const urlRe = /^https?:\/\/.+$/;

  if (!name || name.length < 2 || name.length > 80) {
    return { ok: false, error: "Name must be 2–80 characters." };
  }
  if (!emailRe.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (!playlistName || playlistName.length < 2 || playlistName.length > 120) {
    return { ok: false, error: "Playlist name must be 2–120 characters." };
  }
  if (!urlRe.test(playlistUrl)) {
    return { ok: false, error: "Playlist URL must start with http:// or https://." };
  }
  if (!["spotify", "apple_music", "boomplay", "audiomack", "other"].includes(platform)) {
    return { ok: false, error: "Select a valid platform." };
  }
  if (!genre || genre.length < 2 || genre.length > 60) {
    return { ok: false, error: "Genre must be 2–60 characters." };
  }
  if (!Number.isInteger(followersCount) || followersCount < 0 || followersCount > 10_000_000) {
    return { ok: false, error: "Follower count must be between 0 and 10,000,000." };
  }
  if (bio && bio.length > 500) {
    return { ok: false, error: "Bio must be under 500 characters." };
  }
  if (!Number.isFinite(rateNaira) || rateNaira <= 0) {
    return { ok: false, error: "Enter your rate per placement." };
  }

  return {
    ok: true,
    data: {
      name,
      email,
      whatsapp: i.whatsapp ? String(i.whatsapp).trim() : null,
      instagram: i.instagram ? String(i.instagram).trim() : null,
      playlist_name: playlistName,
      playlist_url: playlistUrl,
      platform: platform as CuratorPlatform,
      genre,
      followers_count: followersCount,
      bio,
      rate_naira: rateNaira,
    },
  };
}

// Maps a platform value to a display label.
export function curatorPlatformLabel(platform: string): string {
  const labels: Record<CuratorPlatform, string> = {
    spotify: "Spotify",
    apple_music: "Apple Music",
    boomplay: "Boomplay",
    audiomack: "Audiomack",
    other: "Other",
  };
  return labels[platform as CuratorPlatform];
}

// Maps a campaign status to a display label and colour.
export function campaignStatusLabel(status: CampaignStatus): {
  label: string;
  tone: "default" | "destructive" | "secondary" | "outline";
} {
  const map: Record<
    CampaignStatus,
    { label: string; tone: "default" | "destructive" | "secondary" | "outline" }
  > = {
    pending: { label: "Pending", tone: "secondary" },
    active: { label: "Active", tone: "default" },
    completed: { label: "Completed", tone: "default" },
    cancelled: { label: "Cancelled", tone: "destructive" },
    disputed: { label: "Disputed", tone: "destructive" },
  };
  return map[status];
}

// Checks whether an email/phone match already exists in the curator table,
// to stop duplicate applications from the same playlist/email.
export async function curatorExists(
  admin: SupabaseClient,
  { email, playlistUrl }: { email: string; playlistUrl: string },
): Promise<boolean> {
  const { data } = await admin
    .from("curators")
    .select("id")
    .or(`email.eq.${email},playlist_url.eq.${playlistUrl}`)
    .limit(1);
  return Boolean(data?.length);
}
