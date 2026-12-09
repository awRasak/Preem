-- Each artist's legal name (or registered label name) for the (C) and (P)
-- lines on streaming platforms. Collected on the artist's first distribution
-- instead of one Preem-wide setting, since artists own their masters.
-- The name is printed publicly on streaming credits, so it is not hidden with
-- a column-level revoke (that would break `select *` on artists for anon).
alter table public.artists add column if not exists rights_holder_name text;
