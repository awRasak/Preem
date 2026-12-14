-- Paid promotion campaigns (Facebook and Instagram). A campaign is a budget,
-- a duration and a release. Saving a draft moves no money: funds are taken from
-- the artist's Preem wallet only when a campaign is launched.
create table if not exists public.promotion_campaigns (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  drop_id uuid not null references public.drops(id) on delete cascade,
  budget_kobo integer not null check (budget_kobo > 0),
  duration_days integer not null check (duration_days between 1 and 30),
  headline text not null check (char_length(headline) between 1 and 120),
  status text not null default 'draft' check (status in ('draft', 'launched', 'paused', 'ended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists promotion_campaigns_artist_idx
  on public.promotion_campaigns (artist_id, created_at desc);

alter table public.promotion_campaigns enable row level security;

drop policy if exists "artists read their own campaigns" on public.promotion_campaigns;
create policy "artists read their own campaigns"
  on public.promotion_campaigns for select
  using (artist_id = auth.uid());
