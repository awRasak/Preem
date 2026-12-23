-- Track which drops have been push-notified to avoid duplicates.
alter table public.drops
  add column if not exists notified_at timestamptz;

comment on column public.drops.notified_at is
  'Timestamp when push notification was sent for this drop. Null = not yet notified.';