-- Two small security ledgers. Both tables have RLS enabled and NO policies,
-- so only the service-role server code can touch them.

-- One payment reference may only confirm one Preem row, regardless of how
-- many times a webhook is delivered or replayed.
create table if not exists public.processed_payments (
  gateway text not null check (gateway in ('paystack', 'squad', 'monipay')),
  reference text not null,
  amount_kobo integer,
  created_at timestamptz not null default now(),
  primary key (gateway, reference)
);

alter table public.processed_payments enable row level security;
revoke all on public.processed_payments from anon, authenticated;
grant all on public.processed_payments to service_role;

-- Shared, serverless-safe throttles for unauthenticated endpoints. The
-- in-memory limiter resets per instance and trusts spoofable IP headers.
create table if not exists public.rate_limit_hits (
  id bigint generated always as identity primary key,
  key text not null,
  created_at timestamptz not null default now()
);
create index if not exists rate_limit_hits_key_time_idx
  on public.rate_limit_hits (key, created_at);

alter table public.rate_limit_hits enable row level security;
revoke all on public.rate_limit_hits from anon, authenticated;
grant all on public.rate_limit_hits to service_role;
