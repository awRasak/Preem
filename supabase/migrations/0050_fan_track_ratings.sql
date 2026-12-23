-- Fan track ratings: thumbs up/down for tracks.
create table if not exists public.fan_track_ratings (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  rating smallint not null check (rating in (-1, 1)),
  created_at timestamptz not null default now(),
  unique (fan_user_id, track_id),
  unique (fan_phone, fan_email, track_id)
);

comment on table public.fan_track_ratings is
  'Fan ratings (thumbs up/down) for tracks. Used for recommendations and "Your year in review".';

create index if not exists idx_fan_track_ratings_user on public.fan_track_ratings(fan_user_id, created_at desc);
create index if not exists idx_fan_track_ratings_track on public.fan_track_ratings(track_id);

alter table public.fan_track_ratings enable row level security;

create policy "fan_track_ratings owner read" on public.fan_track_ratings for select
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_track_ratings owner write" on public.fan_track_ratings for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_track_ratings owner update" on public.fan_track_ratings for update
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_track_ratings owner delete" on public.fan_track_ratings for delete
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );