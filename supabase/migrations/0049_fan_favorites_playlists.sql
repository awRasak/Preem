-- Fan favorites: a fan can heart tracks to build a personal collection.
-- Guest fans are identified by (phone, email) like purchases; signed-in
-- fans by user_id. Same identity model as show_tickets / purchases.
create table if not exists public.fan_favorites (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (fan_user_id, track_id),
  unique (fan_phone, fan_email, track_id)
);

comment on table public.fan_favorites is
  'Tracks a fan has hearted. Guest fans identified by (phone, email); signed-in by user_id.';

create index if not exists idx_fan_favorites_user on public.fan_favorites(fan_user_id, created_at desc);
create index if not exists idx_fan_favorites_phone on public.fan_favorites(fan_phone, fan_email, created_at desc);
create index if not exists idx_fan_favorites_track on public.fan_favorites(track_id);

alter table public.fan_favorites enable row level security;

-- Fan playlists: named collections of tracks.
create table if not exists public.fan_playlists (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  name text not null check (char_length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.fan_playlists is
  'Named track collections created by fans.';

create index if not exists idx_fan_playlists_user on public.fan_playlists(fan_user_id, created_at desc);
create index if not exists idx_fan_playlists_phone on public.fan_playlists(fan_phone, fan_email, created_at desc);

alter table public.fan_playlists enable row level security;

-- Playlist tracks: ordered list of tracks in a playlist.
create table if not exists public.fan_playlist_tracks (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.fan_playlists(id) on delete cascade,
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  position int not null default 0,
  added_at timestamptz not null default now(),
  unique (playlist_id, track_id)
);

create index if not exists idx_fan_playlist_tracks_playlist on public.fan_playlist_tracks(playlist_id, position);

alter table public.fan_playlist_tracks enable row level security;

-- RLS: fans can read/write their own favorites and playlists.
-- Signed-in fans match by user_id; guest fans by (phone, email).
create policy "fan_favorites owner read" on public.fan_favorites for select
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_favorites owner write" on public.fan_favorites for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_favorites owner delete" on public.fan_favorites for delete
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_playlists owner read" on public.fan_playlists for select
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_playlists owner write" on public.fan_playlists for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_playlists owner update" on public.fan_playlists for update
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_playlists owner delete" on public.fan_playlists for delete
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_playlist_tracks owner read" on public.fan_playlist_tracks for select
  using (
    exists (
      select 1 from public.fan_playlists p
      where p.id = fan_playlist_tracks.playlist_id
        and (
          (p.fan_user_id is not null and p.fan_user_id = auth.uid())
          or (p.fan_phone is not null and p.fan_email is not null)
        )
    )
  );

create policy "fan_playlist_tracks owner write" on public.fan_playlist_tracks for insert
  with check (
    exists (
      select 1 from public.fan_playlists p
      where p.id = fan_playlist_tracks.playlist_id
        and (
          (p.fan_user_id is not null and p.fan_user_id = auth.uid())
          or (p.fan_phone is not null and p.fan_email is not null)
        )
    )
  );

create policy "fan_playlist_tracks owner delete" on public.fan_playlist_tracks for delete
  using (
    exists (
      select 1 from public.fan_playlists p
      where p.id = fan_playlist_tracks.playlist_id
        and (
          (p.fan_user_id is not null and p.fan_user_id = auth.uid())
          or (p.fan_phone is not null and p.fan_email is not null)
        )
    )
  );