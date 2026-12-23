-- Canvas: looping video background for tracks (Spotify Canvas-style).
alter table public.drop_tracks
  add column if not exists canvas_video_path text;

comment on column public.drop_tracks.canvas_video_path is
  'Optional looping video (mp4, <8s) shown as the track background in the player.';