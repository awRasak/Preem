-- One row per paid stream: a signed audio URL issued to a fan who owns the
-- track. Written by the server only (service role); admins read it to show
-- stream counts per listener. Fans never read this table directly.
create table if not exists public.track_plays (
  id bigint generated always as identity primary key,
  track_id uuid not null references public.drop_tracks (id) on delete cascade,
  drop_id uuid not null references public.drops (id) on delete cascade,
  fan_phone text,
  fan_email text,
  fan_user_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists track_plays_fan_phone_idx on public.track_plays (fan_phone);
create index if not exists track_plays_fan_email_idx on public.track_plays (lower(fan_email));

alter table public.track_plays enable row level security;
revoke all on public.track_plays from anon, authenticated;
grant all on public.track_plays to service_role;
