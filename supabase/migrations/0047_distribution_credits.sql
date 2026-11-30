-- Distribution cost ledger. Tunearo does not expose a public API for buying
-- credits, so Preem cannot move Paystack money into Tunearo programmatically.
-- What it can do is ring-fence the cash each paid unlock / qualifying drop
-- earns for distribution, and track credits bought on the Tunearo dashboard.
--
-- cash_kobo is the Naira side of the reserve; credits is the Tunearo side.
--   reserve  +cash           money earned and set aside for distribution
--   purchase -cash +credits  cash spent buying Tunearo credits
--   spend          -credits  credits consumed submitting tracks
--   release  -cash           reserve returned to general funds
--   adjustment       ±both   manual correction
create table if not exists public.distribution_credit_entries (
  id uuid primary key default gen_random_uuid(),
  -- Stable idempotency key, e.g. reserve:<drop_id>, spend:<job_id>, or the
  -- payment reference from the Tunearo purchase.
  reference text not null unique,
  kind text not null check (
    kind in ('reserve', 'purchase', 'spend', 'release', 'adjustment')
  ),
  cash_kobo integer not null default 0,
  credits integer not null default 0,
  drop_id uuid references public.drops(id) on delete set null,
  job_id uuid references public.distribution_jobs(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists distribution_credit_entries_created_at_idx
  on public.distribution_credit_entries (created_at desc);
create index if not exists distribution_credit_entries_drop_id_idx
  on public.distribution_credit_entries (drop_id);

alter table public.distribution_credit_entries enable row level security;
revoke all on public.distribution_credit_entries from anon, authenticated;
grant all on public.distribution_credit_entries to service_role;
