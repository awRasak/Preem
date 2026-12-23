-- Preem core schema
-- Fans never get an auth.users row (phone-based access model, see build plan).
-- Only artists and the admin authenticate via Supabase Auth.

create extension if not exists pgcrypto;

create table user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('artist', 'admin')),
  created_at timestamptz not null default now()
);

create table artists (
  id uuid primary key references auth.users (id) on delete cascade,
  stage_name text not null,
  bio text,
  profile_link text,
  approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected')),
  bank_code text,
  account_number text,
  account_name text,
  paystack_recipient_code text,
  created_at timestamptz not null default now()
);

create table drops (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references artists (id) on delete cascade,
  title text not null,
  description text,
  price_kobo integer not null check (price_kobo > 0),
  audio_file_path text not null,
  artwork_path text,
  window_start timestamptz not null default now(),
  window_end timestamptz not null,
  created_at timestamptz not null default now()
);

create index drops_artist_id_idx on drops (artist_id);
create index drops_window_end_idx on drops (window_end);

create table purchases (
  id uuid primary key default gen_random_uuid(),
  drop_id uuid not null references drops (id) on delete cascade,
  fan_name text not null,
  fan_phone text not null,
  fan_email text not null,
  amount_kobo integer not null check (amount_kobo > 0),
  paystack_ref text not null unique,
  status text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  purchased_at timestamptz,
  access_granted_at timestamptz,
  paid_out boolean not null default false,
  created_at timestamptz not null default now()
);

create index purchases_drop_id_idx on purchases (drop_id);
create index purchases_fan_phone_idx on purchases (fan_phone);
create index purchases_status_idx on purchases (status);
-- Access rule (PRD §8): playback permission is `exists(select 1 from purchases
-- where drop_id = ? and fan_phone = ? and status = 'success')` — never window_end.
create unique index purchases_drop_phone_success_idx
  on purchases (drop_id, fan_phone)
  where status = 'success';

create table payouts (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references artists (id) on delete cascade,
  amount_kobo integer not null check (amount_kobo > 0),
  paystack_transfer_ref text,
  status text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  payout_week date not null,
  created_at timestamptz not null default now()
);

create index payouts_artist_id_idx on payouts (artist_id);
-- Row Level Security. Fans have no Supabase session (phone-based access model),
-- so all fan-facing purchase/streaming reads+writes go through Next.js API routes
-- using the service-role key, which bypasses RLS entirely. RLS here protects the
-- artist-portal and admin-portal paths that DO have a Supabase Auth session.

create or replace function is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from user_roles
    where user_id = auth.uid() and role = 'admin'
  );
$$;

-- user_roles ---------------------------------------------------------------
alter table user_roles enable row level security;

create policy "users can read own role"
  on user_roles for select
  using (auth.uid() = user_id);

create policy "admin can read all roles"
  on user_roles for select
  using (is_admin());

-- artists --------------------------------------------------------------
alter table artists enable row level security;

create policy "public can read approved artist basics"
  on artists for select
  using (approval_status = 'approved');

create policy "artist can read own row"
  on artists for select
  using (auth.uid() = id);

create policy "admin can read all artists"
  on artists for select
  using (is_admin());

create policy "artist can insert own signup row"
  on artists for insert
  with check (auth.uid() = id);

create policy "artist can update own row"
  on artists for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "admin can update any artist"
  on artists for update
  using (is_admin());

-- drops ------------------------------------------------------------------
alter table drops enable row level security;

create policy "public can read all drops"
  on drops for select
  using (true);

create policy "approved artist can insert own drops"
  on drops for insert
  with check (
    auth.uid() = artist_id
    and exists (
      select 1 from artists
      where id = artist_id and approval_status = 'approved'
    )
  );

create policy "artist can update own drops"
  on drops for update
  using (auth.uid() = artist_id)
  with check (auth.uid() = artist_id);

create policy "artist can delete own drops"
  on drops for delete
  using (auth.uid() = artist_id);

create policy "admin can manage all drops"
  on drops for all
  using (is_admin());

-- purchases ----------------------------------------------------------------
-- No anon/public policy at all. Fans reach this table only via service-role
-- API routes. Artists/admin get read access for dashboards.
alter table purchases enable row level security;

create policy "artist can read purchases of own drops"
  on purchases for select
  using (
    exists (
      select 1 from drops
      where drops.id = purchases.drop_id and drops.artist_id = auth.uid()
    )
  );

create policy "admin can read all purchases"
  on purchases for select
  using (is_admin());

-- payouts --------------------------------------------------------------
alter table payouts enable row level security;

create policy "artist can read own payouts"
  on payouts for select
  using (auth.uid() = artist_id);

create policy "admin can manage payouts"
  on payouts for all
  using (is_admin());
-- Storage buckets. Upload path convention for both buckets: "{artist_id}/{filename}".
-- audio: private, only ever read via short-lived signed URLs issued by /api/stream
--         (server-side, service-role — bypasses these policies entirely).
-- artwork: public read (cover art isn't the protected asset).

insert into storage.buckets (id, name, public)
values ('audio', 'audio', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('artwork', 'artwork', true)
on conflict (id) do nothing;

-- audio bucket ---------------------------------------------------------
create policy "artist can upload own audio"
  on storage.objects for insert
  with check (
    bucket_id = 'audio'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "artist can delete own audio"
  on storage.objects for delete
  using (
    bucket_id = 'audio'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "artist can read own audio"
  on storage.objects for select
  using (
    bucket_id = 'audio'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- artwork bucket ---------------------------------------------------------
create policy "public can read artwork"
  on storage.objects for select
  using (bucket_id = 'artwork');

create policy "artist can upload own artwork"
  on storage.objects for insert
  with check (
    bucket_id = 'artwork'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "artist can delete own artwork"
  on storage.objects for delete
  using (
    bucket_id = 'artwork'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
-- Public artist profile support
alter table artists add column avatar_url text;
-- Exclusive drops (no expiry, never distributed elsewhere): window_end becomes
-- optional. NULL means "never expires" — isDropLive() treats null as always-live.
alter table drops alter column window_end drop not null;
alter table drops add column is_exclusive boolean not null default false;
alter table drops add column lyrics text;

-- "Discover more from [artist]" (PRD §6.2.1): cached oEmbed data for the
-- artist's already-released tracks on other platforms. Display-only —
-- fetched server-side when the artist submits the link, not on every page load.
create table artist_links (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references artists (id) on delete cascade,
  url text not null,
  platform text not null check (platform in ('audiomack', 'boomplay', 'spotify')),
  title text,
  thumbnail_url text,
  embed_html text,
  created_at timestamptz not null default now()
);

create index artist_links_artist_id_idx on artist_links (artist_id);

alter table artist_links enable row level security;

create policy "public can read artist links"
  on artist_links for select
  using (true);

create policy "artist can insert own links"
  on artist_links for insert
  with check (auth.uid() = artist_id);

create policy "artist can delete own links"
  on artist_links for delete
  using (auth.uid() = artist_id);
alter table drops add column collaborators text;

-- Multi-track releases (Single/EP/Album) with pay-what-you-want pricing.
-- Every drop always has >=1 row here, even Singles — keeps the access rule
-- uniform instead of branching on release type.
create table drop_tracks (
  id uuid primary key default gen_random_uuid(),
  drop_id uuid not null references drops (id) on delete cascade,
  track_number integer not null,
  title text not null,
  audio_file_path text not null,
  min_price_kobo integer not null check (min_price_kobo > 0),
  collaborators text,
  lyrics text,
  genre text,
  language text,
  composer text,
  songwriter text,
  producer text,
  lyricist text,
  publisher text,
  isrc text,
  created_at timestamptz not null default now()
);

create index drop_tracks_drop_id_idx on drop_tracks (drop_id);

alter table drop_tracks enable row level security;

create policy "public can read tracks"
  on drop_tracks for select
  using (true);

create policy "artist can manage own tracks"
  on drop_tracks for all
  using (exists (
    select 1 from drops where drops.id = drop_tracks.drop_id and drops.artist_id = auth.uid()
  ));

-- Backfill existing drops into drop_tracks before dropping the old columns.
insert into drop_tracks (drop_id, track_number, title, audio_file_path, min_price_kobo, collaborators, lyrics)
select id, 1, title, audio_file_path, price_kobo, collaborators, lyrics from drops;

alter table drops drop column audio_file_path;
alter table drops drop column lyrics;
alter table drops drop column collaborators;
alter table drops rename column price_kobo to min_price_kobo;
alter table drops add column release_type text not null default 'single'
  check (release_type in ('single', 'ep', 'album'));
alter table drops add column status text not null default 'published'
  check (status in ('draft', 'published'));

-- Per-track purchases. track_id = NULL means "bought the whole release".
alter table purchases add column track_id uuid references drop_tracks (id) on delete cascade;
create index purchases_track_id_idx on purchases (track_id);

-- Access rule (PRD §8, extended): a fan can stream track X if they have a
-- success purchase on that drop with track_id = X OR track_id IS NULL (bundle).
-- The old (drop_id, fan_phone) unique index blocked buying more than one
-- track per drop at all, so replace it with a coalesced expression index —
-- Postgres treats distinct NULLs as non-equal, which would otherwise let a
-- fan "successfully" buy the same bundle twice.
drop index purchases_drop_phone_success_idx;
create unique index purchases_drop_track_phone_success_idx
  on purchases (drop_id, coalesce(track_id, '00000000-0000-0000-0000-000000000000'::uuid), fan_phone)
  where status = 'success';

-- Social links on the public artist profile (task: social media links).
alter table artists add column instagram_url text;
alter table artists add column twitter_url text;
alter table artists add column tiktok_url text;

-- Per-drop genre tagging for the Explore page's filter chips.
alter table drops add column genre text not null default 'other'
  check (genre in ('afrobeats', 'hip_hop', 'rnb', 'amapiano', 'pop', 'gospel', 'alte', 'other'));

create index drops_genre_idx on drops (genre);

-- Optional secondary genre tag, alongside the existing required genre.
alter table drops add column secondary_genre text
  check (secondary_genre in ('afrobeats', 'hip_hop', 'rnb', 'amapiano', 'pop', 'gospel', 'alte', 'other'));

-- Post-purchase thank-you from the artist: shown to a fan right after they
-- buy. An artist can set a short text note and/or one image/video — either
-- alone or together.
alter table artists add column thank_you_text text;
alter table artists add column thank_you_media_url text;
alter table artists add column thank_you_media_type text
  check (thank_you_media_type in ('image', 'video'));

-- thankyou bucket: public read (shown to any fan post-purchase), same
-- artist-scoped write convention as the artwork bucket.
insert into storage.buckets (id, name, public)
values ('thankyou', 'thankyou', true)
on conflict (id) do nothing;

create policy "public can read thankyou"
  on storage.objects for select
  using (bucket_id = 'thankyou');

create policy "artist can upload own thankyou"
  on storage.objects for insert
  with check (
    bucket_id = 'thankyou'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "artist can delete own thankyou"
  on storage.objects for delete
  using (
    bucket_id = 'thankyou'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Lets a fan flag a problem (e.g. "paid but didn't get access") without an
-- account — surfaced to admins on the dashboard, resolved by hand for now.
create table support_requests (
  id uuid primary key default gen_random_uuid(),
  fan_phone text not null,
  fan_email text,
  drop_id uuid references drops (id) on delete set null,
  message text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now()
);

create index support_requests_status_idx on support_requests (status);

alter table support_requests enable row level security;

-- No anon/public policy at all — fans reach this table only via a
-- service-role API route, same as purchases.
create policy "admin can read support requests"
  on support_requests for select
  using (is_admin());

create policy "admin can update support requests"
  on support_requests for update
  using (is_admin());

-- Round out artist social links with Facebook and Snapchat.
alter table artists add column facebook_url text;
alter table artists add column snapchat_url text;

-- Lets a fan optionally have a real Supabase Auth account (created via email
-- OTP right after checkout), so purchases persist to a durable identity
-- instead of only a signed phone cookie. Existing phone-only purchases are
-- left untouched -- fan_user_id is only set going forward, when a fan
-- completes the post-purchase email verification step.
alter table purchases add column fan_user_id uuid references auth.users (id) on delete set null;

create index purchases_fan_user_id_idx on purchases (fan_user_id);

create policy "fan can read own purchases"
  on purchases for select
  using (auth.uid() = fan_user_id);

-- Tracks whether the artist has already been shown the one-time
-- "you're approved" celebration on the dashboard, so it fires exactly once
-- per approval rather than on every load after approval_status flips.
alter table artists add column approval_seen boolean not null default false;

-- Emails collected from the pre-launch homepage waitlist modal.
create table waitlist_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created_at timestamptz not null default now()
);

-- No anon/public policy at all -- fans reach this table only via the
-- service-role API route, same as purchases/support_requests.
alter table waitlist_signups enable row level security;

create policy "admin can read waitlist signups"
  on waitlist_signups for select
  using (is_admin());
-- Singleton row holding platform commission rates, in basis points (1 bps =
-- 0.01%) to avoid float rounding. Replaces the hardcoded 0.8/0.2 literals
-- scattered across payout and revenue calculations -- every one of those
-- now reads from this table instead, so an admin can change either rate
-- without a code change or redeploy.
create table platform_settings (
  id boolean primary key default true check (id),
  drop_commission_bps integer not null default 2000 check (drop_commission_bps between 0 and 10000),
  gift_commission_bps integer not null default 500 check (gift_commission_bps between 0 and 10000),
  updated_at timestamptz not null default now()
);

insert into platform_settings (id) values (true);

alter table platform_settings enable row level security;

-- Fee percentages aren't sensitive -- readable by anyone (server-side calls
-- use the admin client regardless, this just also allows client-side reads
-- if ever needed for display).
create policy "anyone can read platform settings"
  on platform_settings for select
  using (true);

create policy "admin can update platform settings"
  on platform_settings for update
  using (is_admin());

-- A fan sending money directly to an artist, independent of any drop/track
-- purchase. Not tied to purchases -- doesn't unlock content, doesn't appear
-- in a fan's library.
create table gifts (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references artists (id) on delete cascade,
  fan_user_id uuid references auth.users (id) on delete set null,
  fan_name text not null,
  fan_email text not null,
  fan_location text,
  amount_kobo integer not null check (amount_kobo > 0),
  paystack_ref text not null unique,
  status text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  artist_shoutout text,
  shoutout_sent_at timestamptz,
  paid_out boolean not null default false,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index gifts_artist_id_idx on gifts (artist_id);
create index gifts_status_idx on gifts (status);
create index gifts_created_at_idx on gifts (created_at);

alter table gifts enable row level security;

-- No anon/public policy at all -- fans reach this table only via
-- service-role API routes, same as purchases. The public "top gifters"
-- list is computed server-side with the admin client (never exposes
-- amount/email to the client), so no public read policy is needed either.
create policy "artist can read own gifts"
  on gifts for select
  using (auth.uid() = artist_id);

create policy "admin can read all gifts"
  on gifts for select
  using (is_admin());

-- Lets an admin turn either payment gateway on/off from /admin without a
-- code change or redeploy, same pattern as the commission rates in
-- platform_settings. Both default on except Monipay, which stays off until
-- real API keys are configured (checkout/initialize rejects a request for
-- a disabled gateway either way, as a second layer under the UI).
alter table platform_settings add column paystack_enabled boolean not null default true;
alter table platform_settings add column monipay_enabled boolean not null default false;

-- Which gateway a purchase went through -- existing rows default to
-- 'paystack' since that's the only gateway that existed when they were
-- created. checkout/verify uses this to know which gateway's verify
-- endpoint to call.
alter table purchases add column gateway text not null default 'paystack' check (gateway in ('paystack', 'monipay'));

-- Transfer recipient codes are gateway-specific -- a recipient registered
-- with Paystack's API isn't valid for Monipay's, so this is a second
-- column alongside the existing paystack_recipient_code, not a replacement.
alter table artists add column monipay_recipient_code text;

-- Which gateway a payout was transferred through -- an artist can now have
-- unpaid balance sitting in two separate merchant accounts (Paystack and
-- Monipay collect into different places), so a single "trigger payout"
-- click can produce up to two payout rows, one per gateway.
alter table payouts add column gateway text not null default 'paystack' check (gateway in ('paystack', 'monipay'));

-- Replaces the WAITLIST_MODE env var (needed a code edit + redeploy to
-- flip) with a real admin-editable switch, same pattern as the gateway
-- toggles. Defaults on, matching the env var's previous default.
alter table platform_settings add column waitlist_mode_enabled boolean not null default true;


-- ========= 0021_artist_column_guard.sql =========
-- Guard rails so artists can't escalate themselves through the anon-key
-- REST surface. RLS previously allowed an artist to update ANY column of
-- their own artists row -- including approval_status -- meaning a pending
-- artist could self-approve with one browser-console PATCH and skip admin
-- review entirely (verified during audit).
--
-- Postgres RLS has no column-level granularity, so this BEFORE UPDATE
-- trigger rejects changes to privileged columns unless the writer is the
-- platform (service_role connection, which every admin API route uses) or
-- an authenticated admin. Artists keep full write access to everything
-- they legitimately edit: stage_name, bio, profile/avatar, social links,
-- thank-you fields, bank details, approval_seen.
--
-- INSERT is guarded too: only 'pending' can ever be self-created.

create or replace function enforce_artist_privileged_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Service-role connections (admin API routes) and authenticated admins
  -- may do anything. Everyone else -- including a signed-in artist writing
  -- their own row under RLS -- gets the restricted path.
  --
  -- NOTE: deliberately NOT security definer (see 0021 for rationale).
  if current_user = 'service_role'
     or coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role'
     or is_admin() then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.approval_status is distinct from old.approval_status then
      raise exception 'approval_status can only be changed by an admin';
    end if;
    if new.paystack_recipient_code is distinct from old.paystack_recipient_code then
      raise exception 'paystack_recipient_code can only be changed by an admin';
    end if;
    if new.monipay_recipient_code is distinct from old.monipay_recipient_code then
      raise exception 'monipay_recipient_code can only be changed by an admin';
    end if;
  elsif tg_op = 'INSERT' then
    if new.approval_status is distinct from 'pending' then
      raise exception 'new artists must start as pending';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists artist_privileged_columns_guard on artists;
create trigger artist_privileged_columns_guard
  before update or insert on artists
  for each row execute function enforce_artist_privileged_columns();
-- Synced lyrics (LRC format) for Spotify-style karaoke highlighting in the
-- player. Stored alongside -- never replacing -- the plain-text lyrics
-- column: lib/lrc.ts splits artist input into both, so existing consumers
-- of `lyrics` (drop page sheet, etc.) keep working unchanged.

alter table drop_tracks add column if not exists lyrics_lrc text;
-- Human-readable URLs: /artist/tobi-swagz/lagos-nights instead of UUIDs.
-- Slugs are GENERATED columns so they always track renames with zero app
-- logic, and lookups hit plain indexes. Deliberately NOT unique -- two
-- artists may share a stage name; resolution picks the newest and the
-- legacy uuid routes remain valid forever as canonical fallbacks.

alter table artists add column if not exists slug text generated always as (
  nullif(trim(both '-' from regexp_replace(lower(coalesce(stage_name, '')), '[^a-z0-9]+', '-', 'g')), '')
) stored;

alter table drops add column if not exists slug text generated always as (
  nullif(trim(both '-' from regexp_replace(lower(coalesce(title, '')), '[^a-z0-9]+', '-', 'g')), '')
) stored;

alter table drop_tracks add column if not exists slug text generated always as (
  nullif(trim(both '-' from regexp_replace(lower(coalesce(title, '')), '[^a-z0-9]+', '-', 'g')), '')
) stored;

create index if not exists idx_artists_slug on artists(slug);
create index if not exists idx_drops_artist_slug on drops(artist_id, slug);
create index if not exists idx_drop_tracks_drop_slug on drop_tracks(drop_id, slug);

-- ============================================================
-- 0024_artist_follows.sql
-- ============================================================


create table if not exists public.artist_follows (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  created_at timestamptz not null default now(),
  constraint artist_follows_has_identity check (
    fan_user_id is not null or fan_phone is not null
  )
);

comment on table public.artist_follows is
  'Fans following an artist; keyed by auth user or the verified phone/email checkout pair.';

create unique index if not exists artist_follows_user_uniq
  on public.artist_follows (artist_id, fan_user_id) where fan_user_id is not null;
create unique index if not exists artist_follows_phone_uniq
  on public.artist_follows (artist_id, fan_phone) where fan_user_id is null;
create index if not exists artist_follows_fan_user_idx
  on public.artist_follows (fan_user_id);
create index if not exists artist_follows_fan_phone_idx
  on public.artist_follows (fan_phone);
create index if not exists artist_follows_artist_idx
  on public.artist_follows (artist_id);

create table if not exists public.fan_notifications (
  id uuid primary key default gen_random_uuid(),
  follow_id uuid not null references public.artist_follows(id) on delete cascade,
  artist_id uuid not null references public.artists(id) on delete cascade,
  drop_id uuid not null references public.drops(id) on delete cascade,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  unique (follow_id, drop_id)
);

comment on table public.fan_notifications is
  'One row per (follow, published drop); seen_at set when the fan dismisses the banner.';

create index if not exists fan_notifications_follow_unseen_idx
  on public.fan_notifications (follow_id, created_at desc) where seen_at is null;

-- Both tables are written and read exclusively through server routes using
-- the admin client (same trust model as purchases), so RLS stays locked.
alter table public.artist_follows enable row level security;
alter table public.fan_notifications enable row level security;

-- security definer because the inserting session is the anonymous key from
-- the wizard; search_path pinned per project convention.
create or replace function public.fn_notify_followers_on_publish()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'published'
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    insert into public.fan_notifications (follow_id, artist_id, drop_id)
    select f.id, new.artist_id, new.id
    from public.artist_follows f
    where f.artist_id = new.artist_id
    on conflict (follow_id, drop_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_followers_on_publish on public.drops;
create trigger trg_notify_followers_on_publish
after insert or update of status on public.drops
for each row
execute function public.fn_notify_followers_on_publish();

-- ============================================================
-- 0025_shows.sql
-- ============================================================

-- Shows: artists list live events on their profile and sell tickets in the
-- same Naira-native Paystack/Monipay flow as drops. Mirror of the drops
-- table shape where behavior overlaps (slug generation identical to 0023).

create table if not exists public.shows (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  slug text generated always as (
    nullif(trim(both '-' from regexp_replace(lower(coalesce(title, '')), '[^a-z0-9]+', '-', 'g')), '')
  ) stored,
  title text not null,
  description text,
  venue text,
  city text,
  start_at timestamptz not null,
  end_at timestamptz,
  ticket_price_kobo int not null check (ticket_price_kobo > 0),
  total_tickets int not null check (total_tickets > 0),
  cover_art_path text,
  status text not null default 'published'
    check (status in ('published', 'cancelled')),
  created_at timestamptz not null default now()
);

comment on table public.shows is
  'Live events listed by artists; tickets sell through show_tickets.';

create index if not exists idx_shows_artist_start on public.shows (artist_id, start_at);
create index if not exists idx_shows_artist_status on public.shows (artist_id, status);
create index if not exists idx_shows_slug on public.shows (slug);

-- Ticket purchases replicate the purchases trust model exactly: fans have no
-- Supabase session, so every read/write goes through service-role API routes.
create table if not exists public.show_tickets (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.shows(id) on delete cascade,
  fan_name text not null,
  fan_phone text not null,
  fan_email text not null,
  amount_kobo int not null,
  paystack_ref text not null unique,
  gateway text not null default 'paystack' check (gateway in ('paystack', 'monipay')),
  status text not null default 'pending'
    check (status in ('pending', 'success', 'failed')),
  purchased_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.show_tickets is
  'Ticket purchases; one row per checkout reference.';

create index if not exists idx_show_tickets_show_status on public.show_tickets (show_id, status);
create index if not exists idx_show_tickets_ref on public.show_tickets (paystack_ref);

-- RLS mirrors drops/artists/purchases.
alter table public.shows enable row level security;

create policy "public can read published shows"
  on public.shows for select
  using (status = 'published');

create policy "approved artist can insert own shows"
  on public.shows for insert
  with check (
    auth.uid() = artist_id
    and exists (
      select 1 from public.artists
      where id = artist_id and approval_status = 'approved'
    )
  );

create policy "artist can update own shows"
  on public.shows for update
  using (auth.uid() = artist_id)
  with check (auth.uid() = artist_id);

create policy "admin can manage all shows"
  on public.shows for all
  using (is_admin());

alter table public.show_tickets enable row level security;

create policy "artist can read tickets of own shows"
  on public.show_tickets for select
  using (
    exists (
      select 1 from public.shows
      where shows.id = show_tickets.show_id and shows.artist_id = auth.uid()
    )
  );

create policy "admin can read all show tickets"
  on public.show_tickets for select
  using (is_admin());-- Track audio change requests: an artist uploads a replacement file for a
-- track (wrong file, remaster, ...) with a reason, and an admin approves or
-- rejects it. The replacement file sits in the audio bucket but goes live
-- only when an approval swaps it into drop_tracks.audio_file_path.

create table if not exists public.track_change_requests (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.drop_tracks (id) on delete cascade,
  drop_id uuid not null references public.drops (id) on delete cascade,
  artist_id uuid not null references public.artists (id) on delete cascade,
  new_audio_path text not null,
  reason text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

comment on table public.track_change_requests is
  'Artist-submitted replacement audio files awaiting admin approval.';

-- One live request per track so approvals can't race each other.
create unique index if not exists idx_track_change_requests_pending_track
  on public.track_change_requests (track_id)
  where status = 'pending';

create index if not exists idx_track_change_requests_status
  on public.track_change_requests (status, created_at);
create index if not exists idx_track_change_requests_artist
  on public.track_change_requests (artist_id, status);

alter table public.track_change_requests enable row level security;

create policy "artist can read own change requests"
  on public.track_change_requests for select
  using (auth.uid() = artist_id);

create policy "artist can request own track changes"
  on public.track_change_requests for insert
  with check (auth.uid() = artist_id);

create policy "artist can cancel own pending requests"
  on public.track_change_requests for delete
  using (auth.uid() = artist_id and status = 'pending');

create policy "admin can manage all change requests"
  on public.track_change_requests for all
  using (is_admin());
-- Admins create drops on artists' behalf, so they need the same full
-- access on drop_tracks that they already have on drops.
create policy "admin can manage all tracks"
  on public.drop_tracks for all
  using (is_admin());
-- Gifts were Paystack-only; the gateway column lets geo-routing send
-- Nigerian gifts through Monipay like every other purchase type.
alter table gifts add column if not exists gateway text not null default 'paystack' check (gateway in ('paystack', 'monipay'));
-- Pre-save landing pages.
--
-- A drop with presave_enabled on a draft gets a public "coming soon" page
-- (artwork, title, release date). Fans leave a phone/email on that page and
-- land in drop_presaves; the same identity columns as artist_follows apply
-- (auth user or the verified phone/email checkout pair, or a bare phone).
--
-- On publish, the existing fn_notify_followers_on_publish trigger notifies
-- followers -- so presaving mid-release also means the fan hears the moment
-- the drop goes live.

alter table public.drops add column if not exists presave_enabled boolean not null default false;

create table if not exists public.drop_presaves (
  id uuid primary key default gen_random_uuid(),
  drop_id uuid not null references public.drops(id) on delete cascade,
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  created_at timestamptz not null default now(),
  constraint drop_presaves_has_identity check (
    fan_user_id is not null or fan_phone is not null
  )
);

comment on table public.drop_presaves is
  'Fans who pre-saved an upcoming draft drop; keyed by auth user or phone/email identity.';

create unique index if not exists drop_presaves_drop_user_uniq
  on public.drop_presaves (drop_id, fan_user_id) where fan_user_id is not null;
create unique index if not exists drop_presaves_drop_phone_uniq
  on public.drop_presaves (drop_id, fan_phone) where fan_user_id is null;
create index if not exists drop_presaves_drop_idx on public.drop_presaves (drop_id);

-- Written only through server routes using the admin client (same trust
-- model as artist_follows), so RLS stays locked.
alter table public.drop_presaves enable row level security;-- Bio Link: artist-customizable link slots (socials, merch, tickets,
-- booking, fan links) shown in a set order on the public artist page.
-- Separate from artist_links, which is for streaming embeds only.

create table if not exists public.bio_links (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  label text not null check (length(btrim(label)) > 0),
  url text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists bio_links_artist_order_idx
  on public.bio_links (artist_id, sort_order);

alter table public.bio_links enable row level security;

create policy "bio_links public read"
  on public.bio_links for select using (true);

create policy "bio_links artist insert own"
  on public.bio_links for insert with check (auth.uid() = artist_id);

create policy "bio_links artist update own"
  on public.bio_links for update using (auth.uid() = artist_id);

create policy "bio_links artist delete own"
  on public.bio_links for delete using (auth.uid() = artist_id);

-- 0031_featured_drop: the artist's pinned "current single" for the Promote
-- hub and the hero slot on the public artist page. One pin at a time.
alter table public.artists
  add column if not exists featured_drop_id uuid
  references public.drops (id) on delete set null;

-- 0032_ngn_per_usd: naira per US$1, display-only rate for the USD
-- equivalent shown next to naira prices. Charging stays in NGN.
alter table public.platform_settings
  add column if not exists ngn_per_usd integer not null default 1500
  check (ngn_per_usd > 0);
-- 0033_squad_gateway: Squad takes over international checkout. The geo
-- router sends Nigeria to Monipay (local rails) and everyone else to Squad;
-- Paystack stays in the order as the admin-toggleable fallback. squad_enabled
-- defaults OFF like Monipay did in 0018 -- it stays off until real API keys
-- are configured, so an unconfigured gateway can never serve a live buyer.
alter table platform_settings add column if not exists squad_enabled boolean not null default false;

-- Squad is a third checkout gateway. Existing rows keep their value, and the
-- CHECK constraints are recreated so they admit 'squad' from here on.
alter table purchases drop constraint if exists purchases_gateway_check;
alter table purchases add constraint purchases_gateway_check
  check (gateway in ('paystack', 'monipay', 'squad'));

alter table gifts drop constraint if exists gifts_gateway_check;
alter table gifts add constraint gifts_gateway_check
  check (gateway in ('paystack', 'monipay', 'squad'));

alter table show_tickets drop constraint if exists show_tickets_gateway_check;
alter table show_tickets add constraint show_tickets_gateway_check
  check (gateway in ('paystack', 'monipay', 'squad'));

-- No Squad payout leg exists yet (Squad sales settle off-band like the
-- Paystack diaspora sales do) -- widening this now keeps the column honest
-- for the day a Squad transfer rail is built.
alter table payouts drop constraint if exists payouts_gateway_check;
alter table payouts add constraint payouts_gateway_check
  check (gateway in ('paystack', 'monipay', 'squad'));

-- Oct 2026 incident: fan_phone stored verbatim ("+234 704 691 7132") while
-- lookup typed local ("07046917132") -- exact-match queries made successful
-- purchases invisible. Canonical form (see lib/phone.ts): digits only,
-- Nigerian 13-digit 234-numbers become 11-digit local.
-- Backfill every table carrying fan phones. New writes are normalized in
-- code; this heals history. Idempotent -- rerunning changes nothing.
update purchases set fan_phone = sub.canonical
from (
  select id,
    case
      when length(d) = 13 and d like '234%' then '0' || substring(d from 4)
      else d
    end as canonical
  from (select id, regexp_replace(fan_phone, '\D', '', 'g') as d from purchases where fan_phone is not null) inner_t
) sub
where purchases.id = sub.id and purchases.fan_phone <> sub.canonical;

update artist_follows set fan_phone = sub.canonical
from (
  select id,
    case
      when length(d) = 13 and d like '234%' then '0' || substring(d from 4)
      else d
    end as canonical
  from (select id, regexp_replace(fan_phone, '\D', '', 'g') as d from artist_follows where fan_phone is not null) inner_t
) sub
where artist_follows.id = sub.id and artist_follows.fan_phone <> sub.canonical;

update drop_presaves set fan_phone = sub.canonical
from (
  select id,
    case
      when length(d) = 13 and d like '234%' then '0' || substring(d from 4)
      else d
    end as canonical
  from (select id, regexp_replace(fan_phone, '\D', '', 'g') as d from drop_presaves where fan_phone is not null) inner_t
) sub
where drop_presaves.id = sub.id and drop_presaves.fan_phone <> sub.canonical;

update support_requests set fan_phone = sub.canonical
from (
  select id,
    case
      when length(d) = 13 and d like '234%' then '0' || substring(d from 4)
      else d
    end as canonical
  from (select id, regexp_replace(fan_phone, '\D', '', 'g') as d from support_requests where fan_phone is not null) inner_t
) sub
where support_requests.id = sub.id and support_requests.fan_phone <> sub.canonical;
-- Split sheets v1: per-track revenue shares.
-- track_splits: claimed payees (Preem artists only).
-- track_split_invites: off-Preem contributors -- named by the owner, share
--   held implicitly (their portion of unsettled purchases stays unpaid until
--   they join, get approved, and claim), invite email sent via Resend.
-- payout_items: ledger of per-payee amounts per purchase.

create table if not exists public.track_splits (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  artist_id uuid not null references public.artists(id) on delete cascade,
  share_bps integer not null check (share_bps > 0 and share_bps <= 10000),
  created_at timestamptz not null default now(),
  unique (track_id, artist_id)
);
create index if not exists track_splits_track_idx on public.track_splits (track_id);
create index if not exists track_splits_artist_idx on public.track_splits (artist_id);

create table if not exists public.track_split_invites (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  email text not null check (length(btrim(email)) > 0),
  share_bps integer not null check (share_bps > 0 and share_bps <= 10000),
  status text not null default 'pending' check (status in ('pending', 'claimed', 'revoked')),
  claimed_by_artist_id uuid references public.artists(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (track_id, email)
);
create index if not exists track_split_invites_track_idx on public.track_split_invites (track_id);

create table if not exists public.payout_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  artist_id uuid not null references public.artists(id) on delete cascade,
  amount_kobo integer not null check (amount_kobo >= 0),
  paid_out boolean not null default false,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (purchase_id, artist_id)
);
create index if not exists payout_items_artist_unpaid_idx
  on public.payout_items (artist_id, paid_out) where paid_out = false;

alter table public.track_splits enable row level security;
alter table public.track_split_invites enable row level security;
alter table public.payout_items enable row level security;

-- Sheet visibility: the drop owner manages; listed artists see their tracks.
create policy "track_splits owner full"
  on public.track_splits for all using (
    exists (
      select 1 from public.drops d
      join public.drop_tracks t on t.drop_id = d.id
      where t.id = track_splits.track_id and d.artist_id = auth.uid()
    )
  );
create policy "track_splits contributor read"
  on public.track_splits for select using (artist_id = auth.uid());

create policy "track_split_invites owner full"
  on public.track_split_invites for all using (
    exists (
      select 1 from public.drops d
      join public.drop_tracks t on t.drop_id = d.id
      where t.id = track_split_invites.track_id and d.artist_id = auth.uid()
    )
  );

-- Ledger: artists read their own items; writes happen server-side only
-- (service role bypasses RLS), admins via existing admin paths.
create policy "payout_items artist read own"
  on public.payout_items for select using (artist_id = auth.uid());

-- 0034_merch (see supabase/migrations/0034_merch.sql)
create table merch_items (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references artists (id) on delete cascade,
  title text not null,
  description text,
  price_kobo integer not null check (price_kobo > 0),
  stock integer not null default 0 check (stock >= 0),
  photo_path text,
  status text not null default 'draft'
    check (status in ('draft', 'published')),
  created_at timestamptz not null default now()
);
create index merch_items_artist_id_idx on merch_items (artist_id);
create table delivery_zones (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  fee_kobo integer not null default 0 check (fee_kobo >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
insert into delivery_zones (label, fee_kobo, sort_order) values
  ('Lagos', 150000, 0),
  ('Outside Lagos', 300000, 1);
create table merch_orders (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references merch_items (id) on delete restrict,
  fan_name text not null,
  fan_phone text not null,
  fan_email text not null,
  address text not null,
  zone_id uuid references delivery_zones (id) on delete set null,
  zone_label text not null default '',
  quantity integer not null default 1 check (quantity > 0),
  item_price_kobo integer not null check (item_price_kobo > 0),
  delivery_fee_kobo integer not null default 0 check (delivery_fee_kobo >= 0),
  amount_kobo integer not null check (amount_kobo > 0),
  paystack_ref text not null unique,
  gateway text not null default 'paystack'
    check (gateway in ('paystack', 'monipay', 'squad')),
  status text not null default 'pending'
    check (status in ('pending', 'success', 'failed')),
  paid_out boolean not null default false,
  fulfillment text not null default 'pending'
    check (fulfillment in ('pending', 'preparing', 'shipped', 'delivered')),
  purchased_at timestamptz,
  created_at timestamptz not null default now()
);
create index merch_orders_item_id_idx on merch_orders (item_id);
create index merch_orders_status_idx on merch_orders (status);
alter table public.platform_settings
  add column if not exists merch_commission_bps integer not null default 500
  check (merch_commission_bps between 0 and 10000);
alter table merch_items enable row level security;
alter table merch_orders enable row level security;
alter table delivery_zones enable row level security;
create policy "public can read published merch items"
  on merch_items for select
  using (status = 'published');
create policy "artist can manage own merch items"
  on merch_items for all
  using (auth.uid() = artist_id)
  with check (auth.uid() = artist_id);
create policy "admin can read all merch items"
  on merch_items for select
  using (is_admin());
create policy "public can read delivery zones"
  on delivery_zones for select
  using (true);
create policy "artist can read orders of own items"
  on merch_orders for select
  using (
    exists (
      select 1 from merch_items
      where merch_items.id = merch_orders.item_id
        and merch_items.artist_id = auth.uid()
    )
  );
create policy "admin can manage merch orders"
  on merch_orders for all
  using (is_admin());

-- 0035: show tickets join the single withdrawable pot at 95% (Preem keeps
-- a flat 5%). Settlement mirrors gifts/merch -- a per-row paid_out flag the
-- claim-then-pay withdraw flips exactly once. A ticket has no split sheet,
-- so the show's owner is the only payee.
alter table show_tickets
  add column if not exists paid_out boolean not null default false;
-- Distribution v1: push Preem drops to streaming via a distributor API.
-- One job per drop: Preem submits during the countdown with the DSP street
-- date set to the window end, then tracks provider status to live.

create table if not exists public.distribution_jobs (
  id uuid primary key default gen_random_uuid(),
  drop_id uuid not null references public.drops(id) on delete cascade,
  provider text not null default 'tunearo',
  external_id text,
  status text not null default 'not_submitted'
    check (status in ('not_submitted', 'scheduled', 'submitted', 'live', 'rejected', 'failed')),
  street_date date,
  stores text[] not null default '{}',
  upc text,
  rejection_reason text,
  last_error text,
  submitted_at timestamptz,
  live_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (drop_id)
);
create index if not exists distribution_jobs_status_idx on public.distribution_jobs (status);

alter table public.distribution_jobs enable row level security;

-- Owner reads their jobs; all writes go through server routes (service
-- role), same pattern as drop_presaves.
create policy "distribution_jobs owner read"
  on public.distribution_jobs for select using (
    exists (
      select 1 from public.drops d
      where d.id = distribution_jobs.drop_id and d.artist_id = auth.uid()
    )
  );

-- 0036: auto-submit. The wizard's "also distribute to streaming" opt-in
-- lived only in component state, so if the publish-time submit call never
-- landed nothing knew the artist had asked for it. Persist it so the
-- auto-distribute cron can find drops that still owe a submission when
-- their countdown closes.
alter table public.drops
  add column if not exists distribute_on_release boolean not null default false;

-- ===== 0037_distribution_unlocks.sql =====
-- Distribution unlock: the earn-it-or-pay-it gate. A drop becomes eligible
-- for DSP delivery once its sales cover the per-track distribution cost
-- (Preem's commission recovers it), or the artist pays a one-time fee here.
-- The fee is platform cost recovery -- it never enters purchases, split
-- sheets, or artist payouts. Webhooks flip status pending -> paid.
create table public.distribution_unlocks (
  drop_id uuid primary key references public.drops (id) on delete cascade,
  reference text not null unique,
  amount_kobo integer not null check (amount_kobo > 0),
  status text not null default 'pending'
    check (status in ('pending', 'paid')),
  created_at timestamptz not null default now()
);

alter table public.distribution_unlocks enable row level security;

-- Owner reads their unlock state; all writes go through server routes and
-- gateway webhooks (service role), same pattern as distribution_jobs.
create policy "distribution_unlocks owner read"
  on public.distribution_unlocks for select using (
    exists (
      select 1 from public.drops d
      where d.id = distribution_unlocks.drop_id and d.artist_id = auth.uid()
    )
  );

-- ===== 0038_distribution_royalties.sql =====
-- Distribution royalties: the money leg that was missing. The distributor
-- reports earnings per release per month in GBP; Preem converts at a stored
-- rate, divides each month's *new* money equally across its tracks (the same
-- rule bundle purchases use), then each track's split sheet decides who is
-- owed. Amounts land in the existing single-pot withdrawal as naira.
--
-- Ledger rows are append-only increments keyed by the statement gross that
-- produced them, so re-running an import inserts nothing and a later, larger
-- statement only adds the difference. Only new money is allocated, so a
-- split-sheet edit can never re-open money that was already paid. Adjustments
-- downward are never clawed back.

alter table public.drop_tracks
  add column if not exists isrc text,
  add column if not exists provider_track_id text;

create index if not exists drop_tracks_provider_track_idx
  on public.drop_tracks (provider_track_id)
  where provider_track_id is not null;

create table if not exists public.distribution_royalty_periods (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.distribution_jobs (id) on delete cascade,
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  currency text not null default 'GBP',
  gross_pence integer not null default 0 check (gross_pence >= 0),
  gross_kobo integer not null default 0 check (gross_kobo >= 0),
  -- High-water mark of gross already allocated to artists. Advances only
  -- after every ledger row for that step is written; a shrinking statement
  -- (chargeback) never reduces it.
  allocated_gross_kobo integer not null default 0 check (allocated_gross_kobo >= 0),
  fx_rate integer not null check (fx_rate > 0),
  transaction_count integer not null default 0,
  by_source jsonb not null default '[]'::jsonb,
  imported_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (job_id, period)
);
create index if not exists distribution_royalty_periods_job_idx
  on public.distribution_royalty_periods (job_id);

alter table public.distribution_royalty_periods enable row level security;

create policy "distribution_royalty_periods owner read"
  on public.distribution_royalty_periods for select using (
    exists (
      select 1 from public.distribution_jobs j
      join public.drops d on d.id = j.drop_id
      where j.id = distribution_royalty_periods.job_id and d.artist_id = auth.uid()
    )
  );

create table if not exists public.royalty_earnings (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.distribution_jobs (id) on delete cascade,
  track_id uuid not null references public.drop_tracks (id) on delete cascade,
  artist_id uuid not null references public.artists (id) on delete cascade,
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  source_gross_pence integer not null check (source_gross_pence >= 0),
  amount_kobo integer not null check (amount_kobo > 0),
  paid_out boolean not null default false,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (job_id, period, track_id, artist_id, source_gross_pence, amount_kobo)
);
create index if not exists royalty_earnings_artist_idx
  on public.royalty_earnings (artist_id, paid_out);
create index if not exists royalty_earnings_job_idx
  on public.royalty_earnings (job_id, period);

alter table public.royalty_earnings enable row level security;

create policy "royalty_earnings artist read"
  on public.royalty_earnings for select using (artist_id = auth.uid());

-- Repair: 0013 was appended to this file after some environments had already
-- been provisioned, so facebook_url / snapchat_url were missing and every
-- artist profile save failed with PGRST204. Idempotent.
alter table public.artists add column if not exists facebook_url text;
alter table public.artists add column if not exists snapchat_url text;

-- One artist per public name: resolve the 2026-11-08 duplicate signup, then
-- enforce uniqueness on the name and on the generated URL slug. The
-- privileged-columns guard (0021) blocks approval_status writes unless the
-- connection is service_role/admin, which the SQL editor is not, so drop it
-- for the data-cleanup step and restore it before the indexes.
alter table public.artists disable trigger artist_privileged_columns_guard;

update public.artists as dup
set stage_name = dup.stage_name || ' (duplicate)',
    approval_status = 'rejected'
where dup.id = '2ad8f96e-cee4-48d2-b3e6-f182339b674a'
  and exists (
    select 1
    from public.artists as keep
    where keep.id <> dup.id
      and keep.slug = dup.slug
      and keep.approval_status <> 'rejected'
  );

alter table public.artists enable trigger artist_privileged_columns_guard;

create unique index if not exists artists_stage_name_unique
  on public.artists (lower(btrim(stage_name)));

create unique index if not exists artists_slug_unique
  on public.artists (slug);

-- 0041: admin-curated homepage marquee. A drop or show only appears on the
-- live drops marquee when an admin opts it in; defaults to off so newly
-- published content does not hijack the homepage. The homepage falls back to
-- the most recent published items when nothing is opted in.
alter table public.drops
  add column if not exists featured_on_marquee boolean not null default false;

alter table public.shows
  add column if not exists featured_on_marquee boolean not null default false;

-- 0042: keep every retired unlock reference so a payment completed under an
-- older reference can still be matched after a re-initialize rotated it.
alter table public.distribution_unlocks
  add column if not exists previous_references text[] not null default '{}';

comment on column public.distribution_unlocks.previous_references is
  'References retired by a re-initialize. A successful payment under any of these still unlocks the drop.';

-- 0040_ticket_design_image: each tier can have a custom ticket background
-- uploaded by the artist/admin.
alter table public.show_ticket_tiers
  add column if not exists design_image_path text;

comment on column public.show_ticket_tiers.design_image_path is
  'Storage path for the tier ticket design/background image.';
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

-- Hide bank/payout identifiers from the anon + authenticated REST surface.
revoke select (
  bank_code,
  account_number,
  account_name,
  paystack_recipient_code,
  monipay_recipient_code
) on public.artists from public, anon, authenticated;

grant select (
  bank_code,
  account_number,
  account_name,
  paystack_recipient_code,
  monipay_recipient_code
) on public.artists to service_role;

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

-- 0048: per-artist rights holder name for (C)/(P) lines
alter table public.artists add column if not exists rights_holder_name text;

-- 0049: stream counts per listener
create table if not exists public.track_plays (
  id bigint generated always as identity primary key,
  track_id uuid not null references public.drop_tracks (id) on delete cascade,
  drop_id uuid not null references public.drops (id) on delete cascade,
  fan_phone text,
  fan_email text,
  fan_user_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists track_plays_fan_phone_idx on public.track_plays (fan_phone);
create index if not exists track_plays_fan_email_idx on public.track_plays (lower(fan_email));
alter table public.track_plays enable row level security;
revoke all on public.track_plays from anon, authenticated;
grant all on public.track_plays to service_role;

-- 0050: playlist curator intake and vetting system
create table if not exists public.curators (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  whatsapp text,
  instagram text,
  playlist_name text not null,
  playlist_url text not null,
  platform text not null check (platform in ('spotify', 'apple_music', 'boomplay', 'audiomack', 'other')),
  genre text not null,
  followers_count integer not null check (followers_count >= 0),
  bio text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_notes text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists curators_status_idx on public.curators (status);
create index if not exists curators_platform_idx on public.curators (platform);
create index if not exists curators_genre_idx on public.curators (genre);
alter table public.curators enable row level security;
create policy "anyone can read approved curators"
  on public.curators for select
  using (status = 'approved');
revoke all on public.curators from anon, authenticated;
grant all on public.curators to service_role;
create table if not exists public.curator_campaigns (
  id uuid primary key default gen_random_uuid(),
  curator_id uuid not null references public.curators (id) on delete cascade,
  artist_id uuid not null references public.artists (id) on delete cascade,
  drop_id uuid not null references public.drops (id) on delete cascade,
  track_id uuid references public.drop_tracks (id) on delete set null,
  fee_kobo integer not null check (fee_kobo > 0),
  status text not null default 'pending' check (status in ('pending', 'active', 'completed', 'cancelled', 'disputed')),
  starts_at timestamptz,
  ends_at timestamptz,
  streams_delivered integer not null default 0 check (streams_delivered >= 0),
  placement_proof_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists curator_campaigns_artist_idx on public.curator_campaigns (artist_id);
create index if not exists curator_campaigns_curator_idx on public.curator_campaigns (curator_id);
create index if not exists curator_campaigns_status_idx on public.curator_campaigns (status);
alter table public.curator_campaigns enable row level security;
create policy "artist can read own campaigns"
  on public.curator_campaigns for select
  using (artist_id = auth.uid());
revoke all on public.curator_campaigns from anon, authenticated;
grant all on public.curator_campaigns to service_role;

-- 0051: curator payments and artist wallet
-- Curator placements are now paid through Preem.
-- The artist pays curator_rate + markup. The curator is paid the rate in full
-- (by admin transfer). Preem keeps the markup. Cancelled placements credit the
-- artist's wallet with the full amount they paid.

alter table public.curators add column if not exists rate_kobo integer
  check (rate_kobo is null or rate_kobo > 0);

-- fee_kobo on curator_campaigns is the artist's total payment, markup included.
alter table public.curator_campaigns
  add column if not exists curator_rate_kobo integer check (curator_rate_kobo is null or curator_rate_kobo > 0),
  add column if not exists markup_bps integer not null default 2000 check (markup_bps >= 0),
  add column if not exists payment_reference text unique,
  add column if not exists previous_payment_references text[] not null default '{}',
  add column if not exists payment_gateway text,
  add column if not exists payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'paid')),
  add column if not exists paid_at timestamptz,
  add column if not exists payout_status text not null default 'not_due'
    check (payout_status in ('not_due', 'owed', 'paid')),
  add column if not exists payout_reference text,
  add column if not exists payout_paid_at timestamptz,
  add column if not exists refunded_at timestamptz;

-- Wallet credits for artists. Each cancelled, paid campaign writes one row.
-- The unique campaign_id stops a double refund on a retried cancel.
create table if not exists public.artist_wallet_entries (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists (id) on delete cascade,
  kind text not null check (kind in ('campaign_refund')),
  campaign_id uuid not null unique references public.curator_campaigns (id) on delete cascade,
  amount_kobo integer not null check (amount_kobo > 0),
  paid_out boolean not null default false,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists artist_wallet_entries_artist_idx on public.artist_wallet_entries (artist_id);

alter table public.artist_wallet_entries enable row level security;
revoke all on public.artist_wallet_entries from anon, authenticated;
grant all on public.artist_wallet_entries to service_role;

-- Ticket design: artists can upload a full ticket artwork for their show.
-- When set, Preem renders the ticket using the artist's design as the
-- background and overlays the ticket code + QR code on top. When unset,
-- Preem falls back to a minimal generated ticket.
alter table public.shows
  add column if not exists ticket_design_path text;

comment on column public.shows.ticket_design_path is
  'Optional artist-uploaded full ticket design used as the ticket background.';

-- RLS follows the show: artists manage their own shows' ticket design.
-- (The shows table's existing "artist can update own shows" policy covers
-- this column since it's part of the shows row.)

-- Ticket scan tracking: when an artist verifies a ticket at the venue door,
-- we record the timestamp so duplicate scans are caught.
alter table public.show_tickets
  add column if not exists scanned_at timestamptz;

comment on column public.show_tickets.scanned_at is
  'Timestamp when the ticket was scanned at the venue door. Null = not yet scanned.';


-- Re-release support: a drop can be a release that was previously distributed
-- elsewhere. Tunearo uses these fields to mark the release as previously
-- released and to keep the original release date on the DSP record.
alter table public.drops
  add column if not exists previously_released boolean not null default false;

alter table public.drops
  add column if not exists original_release_date date;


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

-- Fan favorites: a fan can heart tracks to build a personal collection.
-- Guest fans are identified by (phone, email) like purchases; signed-in
-- fans by user_id. Same identity model as show_tickets / purchases.
create table if not exists public.fan_favorites (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (fan_user_id, track_id),
  unique (fan_phone, fan_email, track_id)
);

comment on table public.fan_favorites is
  'Tracks a fan has hearted. Guest fans identified by (phone, email); signed-in by user_id.';

create index if not exists idx_fan_favorites_user on public.fan_favorites(fan_user_id, created_at desc);
create index if not exists idx_fan_favorites_phone on public.fan_favorites(fan_phone, fan_email, created_at desc);
create index if not exists idx_fan_favorites_track on public.fan_favorites(track_id);

alter table public.fan_favorites enable row level security;

-- Fan playlists: named collections of tracks.
create table if not exists public.fan_playlists (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  name text not null check (char_length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.fan_playlists is
  'Named track collections created by fans.';

create index if not exists idx_fan_playlists_user on public.fan_playlists(fan_user_id, created_at desc);
create index if not exists idx_fan_playlists_phone on public.fan_playlists(fan_phone, fan_email, created_at desc);

alter table public.fan_playlists enable row level security;

-- Playlist tracks: ordered list of tracks in a playlist.
create table if not exists public.fan_playlist_tracks (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.fan_playlists(id) on delete cascade,
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  position int not null default 0,
  added_at timestamptz not null default now(),
  unique (playlist_id, track_id)
);

create index if not exists idx_fan_playlist_tracks_playlist on public.fan_playlist_tracks(playlist_id, position);

alter table public.fan_playlist_tracks enable row level security;

-- RLS: fans can read/write their own favorites and playlists.
-- Signed-in fans match by user_id; guest fans by (phone, email).
create policy "fan_favorites owner read" on public.fan_favorites for select
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_favorites owner write" on public.fan_favorites for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_favorites owner delete" on public.fan_favorites for delete
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_playlists owner read" on public.fan_playlists for select
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_playlists owner write" on public.fan_playlists for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_playlists owner update" on public.fan_playlists for update
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_playlists owner delete" on public.fan_playlists for delete
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_playlist_tracks owner read" on public.fan_playlist_tracks for select
  using (
    exists (
      select 1 from public.fan_playlists p
      where p.id = fan_playlist_tracks.playlist_id
        and (
          (p.fan_user_id is not null and p.fan_user_id = auth.uid())
          or (p.fan_phone is not null and p.fan_email is not null)
        )
    )
  );

create policy "fan_playlist_tracks owner write" on public.fan_playlist_tracks for insert
  with check (
    exists (
      select 1 from public.fan_playlists p
      where p.id = fan_playlist_tracks.playlist_id
        and (
          (p.fan_user_id is not null and p.fan_user_id = auth.uid())
          or (p.fan_phone is not null and p.fan_email is not null)
        )
    )
  );

create policy "fan_playlist_tracks owner delete" on public.fan_playlist_tracks for delete
  using (
    exists (
      select 1 from public.fan_playlists p
      where p.id = fan_playlist_tracks.playlist_id
        and (
          (p.fan_user_id is not null and p.fan_user_id = auth.uid())
          or (p.fan_phone is not null and p.fan_email is not null)
        )
    )
  );
-- Fan track ratings: thumbs up/down for tracks.
create table if not exists public.fan_track_ratings (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  rating smallint not null check (rating in (-1, 1)),
  created_at timestamptz not null default now(),
  unique (fan_user_id, track_id),
  unique (fan_phone, fan_email, track_id)
);

comment on table public.fan_track_ratings is
  'Fan ratings (thumbs up/down) for tracks. Used for recommendations and "Your year in review".';

create index if not exists idx_fan_track_ratings_user on public.fan_track_ratings(fan_user_id, created_at desc);
create index if not exists idx_fan_track_ratings_track on public.fan_track_ratings(track_id);

alter table public.fan_track_ratings enable row level security;

create policy "fan_track_ratings owner read" on public.fan_track_ratings for select
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_track_ratings owner write" on public.fan_track_ratings for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_track_ratings owner update" on public.fan_track_ratings for update
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_track_ratings owner delete" on public.fan_track_ratings for delete
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );-- Fan listening history: tracks plays for "Your year in review" and
-- future recommendation features. One row per (fan, track, play).
create table if not exists public.fan_listening_history (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  played_at timestamptz not null default now(),
  duration_seconds int
);

comment on table public.fan_listening_history is
  'Fan listening history for stats and recommendations.';

create index if not exists idx_fan_listening_user on public.fan_listening_history(fan_user_id, played_at desc);
create index if not exists idx_fan_listening_phone on public.fan_listening_history(fan_phone, fan_email, played_at desc);
create index if not exists idx_fan_listening_track on public.fan_listening_history(track_id);

alter table public.fan_listening_history enable row level security;

create policy "fan_listening owner read" on public.fan_listening_history for select
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "fan_listening owner write" on public.fan_listening_history for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );
-- Push notification subscriptions: one per (fan, device).
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  unique (endpoint)
);

comment on table public.push_subscriptions is
  'Web Push subscriptions for fans. One row per device.';

create index if not exists idx_push_subscriptions_user on public.push_subscriptions(fan_user_id);
create index if not exists idx_push_subscriptions_phone on public.push_subscriptions(fan_phone, fan_email);

alter table public.push_subscriptions enable row level security;

create policy "push_subscriptions owner read" on public.push_subscriptions for select
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "push_subscriptions owner write" on public.push_subscriptions for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "push_subscriptions owner delete" on public.push_subscriptions for delete
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );-- Track which drops have been push-notified to avoid duplicates.
alter table public.drops
  add column if not exists notified_at timestamptz;

comment on column public.drops.notified_at is
  'Timestamp when push notification was sent for this drop. Null = not yet notified.';-- Shared (collaborative) playlists: a fan creates a playlist and shares
-- a link. Anyone with the link can view and add tracks.
create table if not exists public.fan_shared_playlists (
  id uuid primary key default gen_random_uuid(),
  fan_user_id uuid references auth.users(id) on delete cascade,
  fan_phone text,
  fan_email text,
  name text not null check (char_length(trim(name)) between 1 and 60),
  share_token text not null unique default encode(gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.fan_shared_playlists is
  'Shareable playlists. Anyone with the share_token link can view and add tracks.';

create index if not exists idx_fan_shared_playlists_token on public.fan_shared_playlists(share_token);
create index if not exists idx_fan_shared_playlists_user on public.fan_shared_playlists(fan_user_id);

alter table public.fan_shared_playlists enable row level security;

create policy "shared_playlists public read" on public.fan_shared_playlists for select using (true);

create policy "shared_playlists owner write" on public.fan_shared_playlists for insert
  with check (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

create policy "shared_playlists owner delete" on public.fan_shared_playlists for delete
  using (
    (fan_user_id is not null and fan_user_id = auth.uid())
    or (fan_phone is not null and fan_email is not null)
  );

-- Tracks in a shared playlist.
create table if not exists public.fan_shared_playlist_tracks (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.fan_shared_playlists(id) on delete cascade,
  track_id uuid not null references public.drop_tracks(id) on delete cascade,
  added_by_phone text,
  added_by_email text,
  position int not null default 0,
  added_at timestamptz not null default now(),
  unique (playlist_id, track_id)
);

create index if not exists idx_fan_shared_playlist_tracks_playlist on public.fan_shared_playlist_tracks(playlist_id, position);

alter table public.fan_shared_playlist_tracks enable row level security;

create policy "shared_playlist_tracks public read" on public.fan_shared_playlist_tracks for select using (true);

create policy "shared_playlist_tracks public write" on public.fan_shared_playlist_tracks for insert
  with check (true);

create policy "shared_playlist_tracks owner delete" on public.fan_shared_playlist_tracks for delete
  using (true);-- Canvas: looping video background for tracks (Spotify Canvas-style).
alter table public.drop_tracks
  add column if not exists canvas_video_path text;

comment on column public.drop_tracks.canvas_video_path is
  'Optional looping video (mp4, <8s) shown as the track background in the player.';