"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Home,
  Mic2,
  Music2,
  CalendarDays,
  Users,
  Mail,
  ArrowLeftRight,
  Wallet,
  Settings,
  ShoppingBag,
} from "lucide-react";
import { SignOutButton } from "./SignOutButton";
import { SectionTabs } from "./SectionTabs";

type AdminSection =
  | "home"
  | "artists"
  | "songs"
  | "events"
  | "curators"
  | "listeners"
  | "support"
  | "transactions"
  | "payouts"
  | "merch"
  | "settings";

// Five areas, the same grouping rule as the artist app (docs/ux-navigation.md).
// Pages inside one area are tabs under it, so each page is one tap from its
// siblings instead of one flat list of ten links.
type AdminTab = { section: AdminSection; label: string; href: string; icon: typeof Home };
type AdminArea = {
  key: string;
  label: string;
  href: string;
  icon: typeof Home;
  tabs: AdminTab[];
};

const AREAS: AdminArea[] = [
  { key: "home", label: "Home", href: "/admin", icon: Home, tabs: [] },
  {
    key: "catalogue",
    label: "Catalogue",
    href: "/admin/artists",
    icon: Music2,
    tabs: [
      { section: "artists", label: "Artists", href: "/admin/artists", icon: Mic2 },
      { section: "songs", label: "Songs", href: "/admin/songs", icon: Music2 },
      { section: "events", label: "Events", href: "/admin/events", icon: CalendarDays },
      { section: "curators", label: "Curators", href: "/admin/curators", icon: Users },
    ],
  },
  {
    key: "audience",
    label: "Audience",
    href: "/admin/listeners",
    icon: Users,
    tabs: [
      { section: "listeners", label: "Listeners", href: "/admin/listeners", icon: Users },
      { section: "support", label: "Support", href: "/admin/support", icon: Mail },
    ],
  },
  {
    key: "money",
    label: "Money",
    href: "/admin/transactions",
    icon: ArrowLeftRight,
    tabs: [
      { section: "transactions", label: "Transactions", href: "/admin/transactions", icon: ArrowLeftRight },
      { section: "payouts", label: "Payouts", href: "/admin/payouts", icon: Wallet },
      { section: "merch", label: "Merch", href: "/admin/merch", icon: ShoppingBag },
    ],
  },
  { key: "settings", label: "Settings", href: "/admin/settings", icon: Settings, tabs: [] },
];

const ALL_TABS: AdminTab[] = AREAS.flatMap((area) => area.tabs);

// Only counts that mean "someone needs to act" are shown. Totals (how many
// drops or artists exist) are not, because a number that never changes
// reads as noise.
const ATTENTION_SECTIONS: AdminSection[] = ["support", "merch", "curators"];

// Lives in a layout.tsx above every /admin/* page (except /admin/setup),
// so it stays mounted across navigations instead of remounting per click --
// active section is derived from the URL rather than passed down, since a
// shared layout only renders once per navigation, not per page.
export function AdminShell({
  children,
  badges,
}: {
  children: React.ReactNode;
  // Live counts for the sidebar pills (support open tickets, published
  // drops, approved artists, merch awaiting shipment). Zero renders dimmed,
  // never hidden -- a vanishing nav item reads as broken.
  badges?: Partial<Record<AdminSection, number>>;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length >= 2) {
      router.push(`/admin/search?q=${encodeURIComponent(q)}`);
    }
  }

  const active: AdminSection =
    ALL_TABS.find((tab) => pathname.startsWith(tab.href))?.section ??
    (pathname.startsWith("/admin/settings") ? "settings" : "home");

  const currentArea = AREAS.find(
    (area) => area.tabs.some((tab) => tab.section === active) || (area.key === "home" && active === "home") || (area.key === "settings" && active === "settings"),
  );
  const attentionCount = (area: AdminArea) =>
    area.tabs.reduce(
      (sum, tab) => sum + (ATTENTION_SECTIONS.includes(tab.section) ? badges?.[tab.section] ?? 0 : 0),
      0,
    );

  const pill = (count: number | undefined) => {
    if (count === undefined) return null;
    return (
      <span
        className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
          count > 0 ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted"
        }`}
      >
        {count}
      </span>
    );
  };

  return (
    <div className="sm:flex sm:min-h-screen">
      <aside className="sticky top-0 hidden h-dvh w-60 flex-shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-surface px-4 py-5 sm:flex xl:h-[calc(100dvh/var(--app-zoom))] lg:w-64">
        <Link href="/" className="mb-6 block px-2">
          <Image
            src="/preem-logo.png"
            alt="Preem"
            width={1600}
            height={378}
            className="h-6 w-auto"
            priority
          />
        </Link>
        {AREAS.map((area) => {
          const isActive = currentArea?.key === area.key;
          const Icon = area.icon;
          const count = attentionCount(area);
          return (
            <Link
              key={area.key}
              href={area.href}
              // Every /admin/* page is force-dynamic (revalidate = 0, since
              // an admin needs live data, not stale) -- without this, even
              // clicking the area you're already on re-triggers a full
              // server round trip for no reason.
              onClick={isActive ? (e) => e.preventDefault() : undefined}
              aria-current={isActive ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? "cursor-default bg-surface-2 text-paper"
                  : "text-muted hover:bg-surface-2/50 hover:text-paper"
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive ? "text-accent" : ""}`} />
              <span className="min-w-0 flex-1 truncate">{area.label}</span>
              {area.tabs.some((tab) => ATTENTION_SECTIONS.includes(tab.section)) ? pill(count) : null}
            </Link>
          );
        })}
        <div className="mt-auto space-y-3 pt-4">
          <form onSubmit={handleSearch} className="px-1">
            <div className="relative">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search…"
                className="w-full rounded-lg border border-input-border bg-surface-2 px-3 py-2 pr-8 text-sm text-paper placeholder:text-muted focus:border-accent"
              />
              <button
                type="submit"
                aria-label="Search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-paper"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </button>
            </div>
          </form>
          <SignOutButton redirectTo="/admin/login" />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <nav className="flex items-center justify-between border-b border-line px-5 py-3 sm:hidden">
          <Link href="/" className="block">
            <Image
              src="/preem-logo.png"
              alt="Preem"
              width={1600}
              height={378}
              className="h-6 w-auto"
              priority
            />
          </Link>
          <SignOutButton redirectTo="/admin/login" className="rounded-full border border-line-strong px-3 py-1.5 text-xs text-muted" />
        </nav>

        {currentArea && currentArea.tabs.length > 0 && (
          <SectionTabs
            label={`${currentArea.label} sections`}
            activeKey={active}
            tabs={currentArea.tabs.map((tab) => ({
              key: tab.section,
              label: tab.label,
              href: tab.href,
              count: ATTENTION_SECTIONS.includes(tab.section) ? badges?.[tab.section] : undefined,
            }))}
            className="px-5 pt-12 sm:px-8 sm:pt-6"
          />
        )}

        <div className="pb-16 pt-12 sm:pb-0 sm:pt-0">{children}</div>
      </div>

      {/* Mobile search bar */}
      <div className="fixed inset-x-0 top-0 z-40 border-b border-line bg-surface/95 px-4 py-2 backdrop-blur sm:hidden">
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search…"
            className="flex-1 rounded-lg border border-input-border bg-surface-2 px-3 py-2 text-sm text-paper placeholder:text-muted focus:border-accent"
          />
          <button
            type="submit"
            aria-label="Search"
            className="rounded-lg border border-line-strong px-3 py-2 text-xs font-bold text-muted hover:text-paper"
          >
            Go
          </button>
        </form>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        {AREAS.map((area) => {
          const isActive = currentArea?.key === area.key;
          const Icon = area.icon;
          return (
            <Link
              key={area.key}
              href={area.href}
              onClick={isActive ? (e) => e.preventDefault() : undefined}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[10px] font-bold ${
                isActive ? "text-accent" : "text-muted"
              }`}
            >
              <Icon className="h-4 w-4" />
              {area.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
