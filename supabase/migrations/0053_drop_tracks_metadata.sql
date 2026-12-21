-- Extra track metadata Tunearo QC requires on every track. All nullable so
-- existing rows keep working; the distribution flow sends whatever is set.
alter table public.drop_tracks add column if not exists genre text;
alter table public.drop_tracks add column if not exists language text;
alter table public.drop_tracks add column if not exists composer text;
alter table public.drop_tracks add column if not exists songwriter text;
alter table public.drop_tracks add column if not exists producer text;
alter table public.drop_tracks add column if not exists lyricist text;
alter table public.drop_tracks add column if not exists publisher text;
alter table public.drop_tracks add column if not exists isrc text;
