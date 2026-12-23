-- Shared (collaborative) playlists: a fan creates a playlist and shares
-- a link. Anyone with the link can view and add tracks.
create table if not exists public.fan_shared_playlists (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  name text not null check (char_length(trim(name)) between 1 and 60),
  share_token text not null unique default encode(gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.fan_shared_playlists is
  'Shareable playlists. Anyone with the share_token link can view and add tracks.';

create index if not exists idx_fan_shared_playlists_token on public.fan_shared_playlists(share_token);
create index if not exists idx_fan_shared_playlists_user on public.fan_shared_playlists(fan_user_id);

alter table public.fan_shared_playlists enable row level security;

create policy "shared_playlists public read" on public.fan_shared_playlists for select using (true);

create policy "shared_playlists owner write" on public.fan_shared_playlists for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "shared_playlists owner delete" on public.fan_shared_playlists for delete
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

-- Tracks in a shared playlist.
create table if not exists public.fan_shared_playlist_tracks (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.fan_shared_playlists(id) on delete cascade,
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  added_by_phone text,
  added_by_email text,
  position int not null default 0,
  added_at timestamptz not null default now(),
  unique (playlist_id, track_id)
);

create index if not exists idx_fan_shared_playlist_tracks_playlist on public.fan_shared_playlist_tracks(playlist_id, position);

alter table public.fan_shared_playlist_tracks enable row level security;

create policy "shared_playlist_tracks public read" on public.fan_shared_playlist_tracks for select using (true);

create policy "shared_playlist_tracks public write" on public.fan_shared_playlist_tracks for insert
  with check (true);

create policy "shared_playlist_tracks owner delete" on public.fan_shared_playlist_tracks for delete
  using (true);