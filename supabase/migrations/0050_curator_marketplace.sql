-- Playlist curator intake and vetting system.
-- Artists pay curators for placement on Spotify, Boomplay, Audiomack,
-- Apple Music and other playlist platforms. Preem facilitates the
-- introduction, records the agreement, and tracks delivery -- payment and
-- stream verification happen off-platform (artist pays curator directly,
-- curator shares proof of placement).
create table if not exists public.curators (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  whatsapp text,
  instagram text,
  playlist_name text not null,
  playlist_url text not null,
  platform text not null check (platform in ('spotify', 'apple_music', 'boomplay', 'audiomack', 'other')),
  genre text not null,
  followers_count integer not null check (followers_count >= 0),
  bio text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_notes text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists curators_status_idx on public.curators (status);
create index if not exists curators_platform_idx on public.curators (platform);
create index if not exists curators_genre_idx on public.curators (genre);

-- Intake is submitted by the server (service role); the public never writes
-- this table directly. Approved curators are readable by everyone so artists
-- can browse the marketplace.
alter table public.curators enable row level security;
create policy "anyone can read approved curators"
  on public.curators for select
  using (status = 'approved');
revoke all on public.curators from anon, authenticated;
grant all on public.curators to service_role;

-- A campaign records an artist booking a curator for a release.
create table if not exists public.curator_campaigns (
  id uuid primary key default gen_random_uuid(),
  curator_id uuid not null references public.curators (id) on delete cascade,
  artist_id uuid not null references public.artists (id) on delete cascade,
  drop_id uuid not null references public.drops (id) on delete cascade,
  track_id uuid references public.drop_tracks (id) on delete set null,
  fee_kobo integer not null check (fee_kobo > 0),
  status text not null default 'pending' check (status in ('pending', 'active', 'completed', 'cancelled', 'disputed')),
  starts_at timestamptz,
  ends_at timestamptz,
  streams_delivered integer not null default 0 check (streams_delivered >= 0),
  placement_proof_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists curator_campaigns_artist_idx on public.curator_campaigns (artist_id);
create index if not exists curator_campaigns_curator_idx on public.curator_campaigns (curator_id);
create index if not exists curator_campaigns_status_idx on public.curator_campaigns (status);

-- Server role manages campaigns. Artists read their own campaigns; curators
-- are not necessarily Preem users, so they read via the admin route.
alter table public.curator_campaigns enable row level security;
create policy "artist can read own campaigns"
  on public.curator_campaigns for select
  using (artist_id = auth.uid());
revoke all on public.curator_campaigns from anon, authenticated;
grant all on public.curator_campaigns to service_role;
