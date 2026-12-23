-- Push notification subscriptions: one per (fan, device).
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  unique (endpoint)
);

comment on table public.push_subscriptions is
  'Web Push subscriptions for fans. One row per device.';

create index if not exists idx_push_subscriptions_user on public.push_subscriptions(fan_user_id);
create index if not exists idx_push_subscriptions_phone on public.push_subscriptions(fan_phone, fan_email);

alter table public.push_subscriptions enable row level security;

create policy "push_subscriptions owner read" on public.push_subscriptions for select
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "push_subscriptions owner write" on public.push_subscriptions for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "push_subscriptions owner delete" on public.push_subscriptions for delete
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );