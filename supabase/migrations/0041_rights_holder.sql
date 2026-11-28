-- Legal rights holder name for the C Line (©) and P Line (℗) on distributed
-- releases. Must be the full registered legal name of the entity that owns
-- the rights, not a stage/brand name.
alter table public.platform_settings
  add column if not exists rights_holder_name text;

comment on column public.platform_settings.rights_holder_name is
  'Full registered legal name used for C Line and P Line metadata on distributed releases.';
