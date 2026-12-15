-- Curator placements are now paid through Preem.
-- The artist pays curator_rate + markup. The curator is paid the rate in full
-- (by admin transfer). Preem keeps the markup. Cancelled placements credit the
-- artist's wallet with the full amount they paid.

alter table public.curators add column if not exists rate_kobo integer
  check (rate_kobo is null or rate_kobo > 0);

-- fee_kobo on curator_campaigns is the artist's total payment, markup included.
alter table public.curator_campaigns
  add column if not exists curator_rate_kobo integer check (curator_rate_kobo is null or curator_rate_kobo > 0),
  add column if not exists markup_bps integer not null default 2000 check (markup_bps >= 0),
  add column if not exists payment_reference text unique,
  add column if not exists previous_payment_references text[] not null default '{}',
  add column if not exists payment_gateway text,
  add column if not exists payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'paid')),
  add column if not exists paid_at timestamptz,
  add column if not exists payout_status text not null default 'not_due'
    check (payout_status in ('not_due', 'owed', 'paid')),
  add column if not exists payout_reference text,
  add column if not exists payout_paid_at timestamptz,
  add column if not exists refunded_at timestamptz;

-- Wallet credits for artists. Each cancelled, paid campaign writes one row.
-- The unique campaign_id stops a double refund on a retried cancel.
create table if not exists public.artist_wallet_entries (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists (id) on delete cascade,
  kind text not null check (kind in ('campaign_refund')),
  campaign_id uuid not null unique references public.curator_campaigns (id) on delete cascade,
  amount_kobo integer not null check (amount_kobo > 0),
  paid_out boolean not null default false,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists artist_wallet_entries_artist_idx on public.artist_wallet_entries (artist_id);

alter table public.artist_wallet_entries enable row level security;
revoke all on public.artist_wallet_entries from anon, authenticated;
grant all on public.artist_wallet_entries to service_role;
