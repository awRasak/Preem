-- Defense in depth for payout identifiers. PostgREST kept exposing the
-- column-level-revoked fields on public.artists even after `notify pgrst`,
-- so move the actual values into a table with RLS enabled and NO anon policy.
-- The old columns are cleared; anything reading them from the browser now
-- gets only NULL. All server code reads/writes artist_payout_details via the
-- service-role client.

create table if not exists public.artist_payout_details (
  artist_id uuid primary key references public.artists (id) on delete cascade,
  bank_code text,
  account_number text,
  account_name text,
  paystack_recipient_code text,
  monipay_recipient_code text,
  updated_at timestamptz not null default now()
);

alter table public.artist_payout_details enable row level security;
revoke all on public.artist_payout_details from anon, authenticated;
grant all on public.artist_payout_details to service_role;

-- One-time backfill (never overwrite newer values on a re-run).
insert into public.artist_payout_details (
  artist_id, bank_code, account_number, account_name,
  paystack_recipient_code, monipay_recipient_code
)
select id, bank_code, account_number, account_name,
       paystack_recipient_code, monipay_recipient_code
from public.artists
on conflict (artist_id) do nothing;

-- Remove the values from the publicly readable table. Reversible: they are
-- preserved in artist_payout_details.
update public.artists
set bank_code = null,
    account_number = null,
    account_name = null,
    paystack_recipient_code = null,
    monipay_recipient_code = null
where bank_code is not null
   or account_number is not null
   or account_name is not null
   or paystack_recipient_code is not null
   or monipay_recipient_code is not null;
