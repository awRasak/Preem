import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Nav, NavLink } from "@/components/Nav";
import { Button } from "@/components/Button";
import { Badge } from "@/components/Badge";
import { EarningsComparison } from "@/components/EarningsComparison";
import { FeatureCarousel } from "@/components/FeatureCarousel";
import { HowItWorksSteps } from "@/components/HowItWorksSteps";
import { LiveDropsMarquee } from "@/components/LiveDropsMarquee";
import { MarqueeTicker } from "@/components/MarqueeTicker";
import { ArtistSpotlight } from "@/components/ArtistSpotlight";
import { PaymentTrustRow } from "@/components/PaymentTrustRow";
import { FilmstripGallery } from "@/components/FilmstripGallery";
import { HomeFAQ } from "@/components/HomeFAQ";
import { HomeMobileCta } from "@/components/HomeMobileCta";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { artworkFallback } from "@/lib/placeholder";
import { organizationJsonLd, safeJsonLd } from "@/lib/seo";
import type { Drop } from "@/lib/types";

export const revalidate = 60;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function MarketplacePage() {
  const supabase = await createClient();

  // These three don't depend on each other -- running them sequentially was
  // paying for three full round trips to Supabase before the page could
  // even start rendering, which is where most of the "feels slow on
  // mobile" complaint was coming from. In parallel, the wait is just the
  // slowest of the two instead of the sum.
  const nowIso = new Date().toISOString();
  const [{ data }, {
    data: { user: sessionUser },
  }, { data: showsData }] = await Promise.all([
    supabase
      .from("drops")
      .select("*, artist:artists!drops_artist_id_fkey(id, stage_name, avatar_url, approval_status)")
      .eq("status", "published")
      .order("created_at", { ascending: false }),
    supabase.auth.getUser(),
    supabase
      .from("shows")
      .select("*, artist:artists!shows_artist_id_fkey(id, stage_name, avatar_url), tiers:show_ticket_tiers(id, name, price_kobo, quantity, design, design_image_path, sort_order)")
      .eq("status", "published")
      .gte("start_at", nowIso)
      .order("start_at", { ascending: true })
      .limit(50),
  ]);

  const allPublishedDrops = ((data ?? []) as (Drop & {
    artist: {
      id: string;
      stage_name: string;
      avatar_url: string | null;
      approval_status: string;
    } | null;
  })[]).filter((d) => d.artist?.approval_status === "approved");
  // Auto-fill uses live (not expired) drops; admin-featured picks can override.
  const drops = allPublishedDrops.filter((d) => !d.window_end || d.window_end > nowIso);

  const filmstripArtists = (() => {
    const seen = new Set<string>();
    const out: { id: string; stage_name: string; avatar_url: string | null }[] = [];
    for (const d of drops) {
      const a = d.artist;
      if (!a || seen.has(a.id)) continue;
      seen.add(a.id);
      out.push({ id: a.id, stage_name: a.stage_name, avatar_url: a.avatar_url });
      if (out.length >= 15) break;
    }
    return out;
  })();

  // Sold counts need the service role (show_tickets has no anon RLS).
  const showIds = (showsData ?? []).map((s: { id: string }) => s.id);
  const admin = createAdminClient();
  const { data: soldTickets } =
    showIds.length > 0
      ? await admin
          .from("show_tickets")
          .select("show_id")
          .in("show_id", showIds)
          .eq("status", "success")
      : { data: [] };
  const soldByShow = new Map<string, number>();
  for (const t of soldTickets ?? []) {
    soldByShow.set(t.show_id, (soldByShow.get(t.show_id) ?? 0) + 1);
  }
  const previewShows = ((showsData ?? []) as Array<{
    id: string;
    slug: string | null;
    title: string;
    venue: string | null;
    city: string | null;
    start_at: string;
    sales_close_at: string | null;
    ticket_price_kobo: number;
    total_tickets: number;
    cover_art_path: string | null;
    featured_on_marquee: boolean | null;
    artist: { id: string; stage_name: string; avatar_url: string | null } | null;
    tiers: { id: string; name: string; price_kobo: number; quantity: number; design: string; design_image_path: string | null }[] | null;
  }>).filter((s) => s.artist).map((s) => ({
    id: s.id,
    slug: s.slug,
    title: s.title,
    venue: s.venue,
    city: s.city,
    start_at: s.start_at,
    sales_close_at: s.sales_close_at,
    ticket_price_kobo: s.ticket_price_kobo,
    total_tickets: s.total_tickets,
    cover_art_path: s.cover_art_path,
    featured: Boolean(s.featured_on_marquee),
    soldCount: soldByShow.get(s.id) ?? 0,
    artist: s.artist ?? undefined,
    tiers: (s.tiers ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      price_kobo: t.price_kobo,
      quantity: t.quantity,
      design: t.design,
      design_image_path: t.design_image_path,
    })),
  }));

  // Admin-curated picks override auto-fill when any are saved.
  // Otherwise fall back to the latest cover-art drop per artist.
  // One drop per artist: the first (newest) eligible drop wins.
  const marqueeLimit = 20;
  const eligibleDrops = drops.filter((d) => d.artwork_path?.trim());
  // Admin-featured picks override window expiry; auto-fill stays live-only.
  const featuredDrops = allPublishedDrops.filter(
    (d) => d.artwork_path?.trim() && d.featured_on_marquee,
  );
  const featuredShows = previewShows.filter((s) => s.featured).slice(0, marqueeLimit);
  const hasCuratedDrops = featuredDrops.length > 0;
  const hasCuratedShows = featuredShows.length > 0;
  const chosenShows = hasCuratedShows ? featuredShows : previewShows;

  const seenArtists = new Set<string>();
  const oneDropPerArtist: typeof drops = [];
  const addDrop = (d: (typeof drops)[number]) => {
    if (oneDropPerArtist.length >= marqueeLimit) return;
    if (!d.artwork_path?.trim()) return;
    if (!d.artist_id || seenArtists.has(d.artist_id)) return;
    seenArtists.add(d.artist_id);
    oneDropPerArtist.push(d);
  };

  if (hasCuratedDrops) {
    for (const d of featuredDrops) addDrop(d);
  } else {
    for (const d of eligibleDrops) addDrop(d);
  }

  const marqueeItems = [
    ...oneDropPerArtist.map((d) => ({ kind: "drop" as const, drop: d })),
    ...chosenShows.map((s) => ({ kind: "show" as const, show: s })),
  ];

  // The marketing header never checked who's signed in, so an already
  // authenticated artist or fan always saw a generic "Sign in" button here
  // — indistinguishable from actually being logged out, even though the
  // session was untouched (confirmed: navigating away and back still showed
  // them signed in). Reflect the real session instead.
  let accountHref = "/artist/login";
  let accountLabel = "Sign in";
  if (sessionUser) {
    const { data: roleRow } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", sessionUser.id)
      .maybeSingle();
    if (roleRow?.role === "admin") {
      accountHref = "/admin";
      accountLabel = "Admin";
    } else if (roleRow?.role === "artist") {
      accountHref = "/artist/dashboard";
      accountLabel = "Dashboard";
    } else {
      accountHref = "/fans";
      accountLabel = "My Music Collections";
    }
  }

  return (
    <>
      <Nav searchable>
        <NavLink href="/explore">Explore</NavLink>
        {!sessionUser && <NavLink href="/fans/signup">Sign up</NavLink>}
        {!sessionUser && <NavLink href="/artist/signup">For artists</NavLink>}
        <Button href={accountHref} variant="outline">
          {accountLabel}
        </Button>
      </Nav>
      {/* max-w-6xl lives on per-section wrappers below instead of this
          <main> itself, so the live-drops row, marquee, and filmstrip
          gallery can render as true full-width children and bleed to the
          actual screen edges. A 100vw/negative-margin breakout doesn't work
          here: body has `zoom: 1.25` at laptop+ widths (see globals.css),
          and vw units get double-scaled inside a zoomed subtree, so 100vw
          measures ~2000px in a 1600px viewport instead of matching it. */}
      <main className="w-full flex-1 pb-28 pt-8 sm:pb-8">
        <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
          {/* Hero */}
          <section className="relative px-6 py-16 text-center sm:py-24">
            <video
              autoPlay
              loop
              muted
              playsInline
              className="hero-video-fade absolute inset-0 h-full w-full object-cover"
            >
              <source src="/video/hero-loop.mp4" type="video/mp4" />
            </video>
            <div className="relative mx-auto max-w-lg">
              <div className="mb-4 flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-accent">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                Live — {drops.length} drop{drops.length === 1 ? "" : "s"} open now
              </div>
              <h1 className="text-6xl font-bold leading-none tracking-tight sm:text-8xl">
                Live off
                <br />
                your music.
              </h1>
              <p className="mx-auto mt-4 max-w-sm text-sm text-muted sm:text-base">
                Sell early access to your next drop straight to your fans in
                Nigeria — priced in naira, paid out to your bank account, no
                card ever bounces. Fans pay by card, transfer or USSD; you keep
                80% and withdraw weekly.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Button href="/artist/signup" variant="primary">
                  Start a drop
                </Button>
                <Button href="#how-it-works" variant="outline">
                  See how it works
                </Button>
              </div>
            </div>
          </section>

          {/* Live drops + upcoming shows */}
          <div className="mb-6 mt-24 flex items-center justify-between">
            <h2 className="text-2xl font-bold">Explore</h2>
            <Link
              href="/explore"
              className="text-xs font-bold text-accent underline"
            >
              Explore all →
            </Link>
          </div>
          {marqueeItems.length === 0 && (
            <p className="text-sm text-muted">
              Nothing live yet — check back soon.
            </p>
          )}
        </div>

        {/* Full-bleed: touches the actual screen edges, 0 margin */}
        {marqueeItems.length > 0 && <LiveDropsMarquee items={marqueeItems} />}

        <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
          {/* Feature carousel */}
          <div className="mt-24">
            <FeatureCarousel />
          </div>

          {/* Why Preem exists */}
          <section className="mt-32 grid items-center gap-10 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-accent">
                Why Preem exists
              </p>
              <h2 className="mb-5 max-w-lg text-2xl font-bold leading-tight sm:text-3xl">
                Your fans want to support you directly. Most platforms won&apos;t let
                them.
              </h2>
              <div className="max-w-2xl space-y-4 text-sm text-muted">
                <p>
                  Streaming pays a fraction of what your music is actually worth to
                  the people who love it most. And the platforms built to fix that —
                  sell directly, get paid daily, keep the relationship — weren&apos;t
                  built for artists paying and getting paid in naira. Cards decline.
                  Currencies aren&apos;t supported. Fans give up before they ever get
                  to send you money.
                </p>
                <p>
                  Preem is built the other way around: naira first, your fans&apos;
                  actual payment methods first — card, bank transfer, USSD — so the
                  sale that should&apos;ve happened, happens.
                </p>
              </div>
            </div>
            <div className="relative mx-auto aspect-square w-full max-w-[517px]">
              <Image
                src="/icons/why-preem-exists.png"
                alt=""
                fill
                className="object-contain"
                sizes="380px"
              />
            </div>
          </section>

          {/* Earnings comparison */}
          <div className="mt-32">
            <EarningsComparison />
          </div>
        </div>

        {/* Marquee ticker — full-bleed, touches the actual screen edges */}
        <div className="mt-32">
          <MarqueeTicker />
        </div>

        <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
          {/* How it works */}
          <section id="how-it-works" className="mt-32 scroll-mt-20">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-accent">
              How it works
            </p>
            <h2 className="mb-8 max-w-lg text-2xl font-bold leading-tight sm:text-3xl">
              Three steps. First sale can happen today.
            </h2>
            <HowItWorksSteps />
          </section>

          {/* Pay What You Want split */}
          <section className="mt-32 grid items-center gap-10 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-accent">
                How pricing works
              </p>
              <h2 className="mb-5 text-2xl font-bold leading-tight sm:text-3xl">
                You set the floor. Fans decide how much you&apos;re worth to
                them.
              </h2>
              <p className="mb-4 text-sm text-muted">
                Every drop has a minimum price — never zero, never a fixed
                ceiling. A fan can pay exactly what you asked, or more, if they
                want to show up harder for you. You keep 80% of whatever comes
                in. No hidden fees stacked on top, no surprise deductions
                before payout.
              </p>
              <p className="mb-5 text-sm text-muted/80">
                Preem takes a 20% platform fee per sale. That&apos;s it.
              </p>
              <PaymentTrustRow align="start" />
            </div>
            <div className="relative mx-auto aspect-square w-full max-w-[320px] overflow-hidden rounded-full border border-line-strong">
              <Image
                src={artworkFallback("pricing-split")}
                alt=""
                fill
                className="object-cover"
                sizes="320px"
              />
            </div>
          </section>

          {/* Live vs Exclusive — two full-width stacked sections */}
          <section className="mt-32">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-accent">
              Two ways to drop
            </p>
            <h2 className="mb-8 max-w-lg text-2xl font-bold leading-tight sm:text-3xl">
              Pick what fits the release.
            </h2>
            <div className="card-inset-glow relative h-[420px] overflow-hidden rounded-2xl border border-line bg-card p-5 sm:h-[260px] sm:p-8">
              <Badge status="live">LIVE</Badge>
              <p className="mt-3 max-w-[220px] text-lg font-bold sm:max-w-[260px]">
                For music that&apos;s headed everywhere, eventually.
              </p>
              <p className="mt-2 text-sm text-muted sm:max-w-sm">
                Give your community first access before the track hits
                Spotify, Audiomack, or wherever you release next. Pick the
                date. Preem counts down for your fans, and reminds you when
                it&apos;s time to go public.
              </p>
              <div className="pointer-events-none absolute bottom-0 left-1/2 w-[286px] -translate-x-1/2 sm:left-auto sm:right-0 sm:w-[380px] sm:translate-x-0">
                <Image
                  src="/icons/live-card.png"
                  alt=""
                  width={1191}
                  height={709}
                  sizes="(max-width: 640px) 286px, 380px"
                  className="h-auto w-full"
                  loading="lazy"
                />
              </div>
            </div>
          </section>

          <section className="mt-8">
            <div className="card-inset-glow relative h-[420px] overflow-hidden rounded-2xl border border-line bg-card p-5 sm:h-[260px] sm:p-8">
              <Badge status="exclusive">EXCLUSIVE</Badge>
              <p className="mt-3 max-w-md text-lg font-bold">
                For music that only exists here.
              </p>
              <p className="mt-2 text-sm text-muted sm:max-w-md">
                No release date, no countdown, no other platform — ever. This
                is the drop for your realest supporters: something that will
                never exist anywhere but the place they bought it from you
                directly.
              </p>
              <div className="pointer-events-none absolute bottom-0 left-1/2 w-[286px] -translate-x-1/2 sm:left-auto sm:right-0 sm:w-[380px] sm:translate-x-0">
                <Image
                  src="/icons/exclusive-card.png"
                  alt=""
                  width={1135}
                  height={552}
                  sizes="(max-width: 640px) 286px, 380px"
                  className="h-auto w-full"
                  loading="lazy"
                />
              </div>
            </div>
          </section>

          {/* Trust split */}
          <section className="mt-32 grid items-center gap-10 sm:grid-cols-2">
            <div className="relative order-2 mx-auto aspect-square w-full max-w-[320px] overflow-hidden rounded-full border border-line-strong sm:order-1">
              <Image
                src={artworkFallback("trust-split")}
                alt=""
                fill
                className="object-cover"
                sizes="320px"
              />
            </div>
            <div className="order-1 sm:order-2">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-accent">
                Built differently
              </p>
              <h2 className="mb-5 text-2xl font-bold leading-tight sm:text-3xl">
                Why this works for you specifically.
              </h2>
              <ul className="space-y-4 text-sm text-muted">
                <li>
                  <strong className="text-paper">Naira-native.</strong> Card,
                  bank transfer, USSD — not a foreign checkout that quietly
                  assumes a different economy.
                </li>
                <li>
                  <strong className="text-paper">Paid weekly, directly.</strong>{" "}
                  No waiting on a distributor&apos;s royalty cycle.
                </li>
                <li>
                  <strong className="text-paper">Your data, your fans.</strong>{" "}
                  Every buyer is a real contact — not a stream count
                  you&apos;ll never see again.
                </li>
              </ul>
            </div>
          </section>

          {/* Artist spotlight */}
          <section className="mt-32">
            <ArtistSpotlight />
          </section>
        </div>

        {/* Filmstrip gallery — full-bleed, touches the actual screen edges */}
        <div className="mt-32">
          <FilmstripGallery artists={filmstripArtists} />
        </div>

        <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
          {/* FAQ */}
          <section className="mt-32">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-accent">
              Questions
            </p>
            <h2 className="mb-8 max-w-lg text-2xl font-bold leading-tight sm:text-3xl">
              Everything you need to know.
            </h2>
            <HomeFAQ />
          </section>

          {/* Final CTA */}
          <section className="card-inset-glow mt-32 rounded-[20px] border border-line bg-card p-8 text-center sm:p-11">
            <h2 className="mx-auto max-w-md text-2xl font-bold leading-tight sm:text-3xl">
              Your next drop could be live in the next ten minutes.
            </h2>
            <p className="mx-auto mt-3 max-w-sm text-sm text-muted">
              Upload a track, set your price, share the link. That&apos;s the
              whole thing.
            </p>
            <Button href="/artist/signup" variant="primary" className="mt-5">
              Start a drop
            </Button>
          </section>

          {/* Footer */}
          <footer className="mt-16 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-line pb-10 pt-8 text-xs text-muted">
            <Link href="/explore" className="hover:text-paper">
              Explore
            </Link>
            <Link href="/artist/distribute" className="hover:text-paper">
              Distribute to Spotify
            </Link>
            <Link href="/artist/signup" className="hover:text-paper">
              For Artists
            </Link>
            <Link href="/artist/login" className="hover:text-paper">
              Sign In
            </Link>
            <Link href="/help" className="hover:text-paper">
              Help
            </Link>
            <Link href="/help/best-music-distribution-nigeria" className="hover:text-paper">
              Best distribution
            </Link>
            <Link href="/help/sell-concert-tickets-online-nigeria" className="hover:text-paper">
              Sell tickets
            </Link>
            <Link href="/help/music-pre-save-campaign" className="hover:text-paper">
              Pre-save campaigns
            </Link>
            <Link href="/terms" className="hover:text-paper">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-paper">
              Privacy
            </Link>
          </footer>
        </div>
      </main>

      <HomeMobileCta
        accountHref={accountHref}
        accountLabel={accountLabel}
        showSignInLink={!sessionUser}
      />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(organizationJsonLd()),
        }}
      />
    </>
  );
}
