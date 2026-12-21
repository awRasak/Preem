-- Re-release support: a drop can be a release that was previously
-- distributed elsewhere (and taken down / lost access to) and is now being
-- re-delivered through Preem. Tunearo uses these fields to mark the release
-- as previously released and to keep the original release date on the DSP
-- record instead of treating it as a brand-new original.
alter table public.drops
  add column if not exists previously_released boolean not null default false;

alter table public.drops
  add column if not exists original_release_date date;

comment on column public.drops.previously_released is
  'Whether this release was previously distributed on another platform.';
comment on column public.drops.original_release_date is
  'Original release date when previously_released is true; null otherwise.';
