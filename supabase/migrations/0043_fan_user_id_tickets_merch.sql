-- Add fan_user_id to show_tickets and merch_orders so a signed-in fan's
-- verified account can claim tickets/orders the same way purchases do
-- (see 0014_fan_accounts + checkout/link-account). Nullable: guest
-- checkouts that skip OTP linking leave it null and are still matched by
-- the (phone, email) pair.
alter table public.show_tickets
  add column if not exists fan_user_id uuid references auth.users (id) on delete set null;

alter table public.merch_orders
  add column if not exists fan_user_id uuid references auth.users (id) on delete set null;

create index if not exists idx_show_tickets_fan_user on public.show_tickets (fan_user_id);
create index if not exists idx_merch_orders_fan_user on public.merch_orders (fan_user_id);
