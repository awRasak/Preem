-- Public RLS restricts WHICH artist rows an anonymous caller can see, but
-- not WHICH COLUMNS. `select=*` on /rest/v1/artists therefore exposed every
-- approved artist's bank account and both payout recipient codes to the
-- anon key (and to any approved artist reading another artist's row).
--
-- Revoke only the sensitive columns. The public artist page, admin lists and
-- artist pages have all been switched to the service-role client where those
-- fields are needed, so this closes the anon surface without changing UX.
revoke select (
  bank_code,
  account_number,
  account_name,
  paystack_recipient_code,
  monipay_recipient_code
) on public.artists from public, anon, authenticated;

-- Service-role server code must keep full visibility.
grant select (
  bank_code,
  account_number,
  account_name,
  paystack_recipient_code,
  monipay_recipient_code
) on public.artists to service_role;
