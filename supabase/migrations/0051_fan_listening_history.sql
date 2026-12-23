-- Fan listening history: tracks plays for "Your year in review" and
-- future recommendation features. One row per (fan, track, play).
create table if not exists public.fan_listening_history (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  played_at timestamptz not null default now(),
  duration_seconds int
);

comment on table public.fan_listening_history is
  'Fan listening history for stats and recommendations.';

create index if not exists idx_fan_listening_user on public.fan_listening_history(fan_user_id, played_at desc);
create index if not exists idx_fan_listening_phone on public.fan_listening_history(fan_phone, fan_email, played_at desc);
create index if not exists idx_fan_listening_track on public.fan_listening_history(track_id);

alter table public.fan_listening_history enable row level security;

create policy "fan_listening owner read" on public.fan_listening_history for select
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_listening owner write" on public.fan_listening_history for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );