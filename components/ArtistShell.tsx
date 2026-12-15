import Link from "next/link";
import Image from "next/image";
import { Bell, Megaphone, Banknote, Disc3 } from "lucide-react";
import { Avatar } from "./Avatar";
import { HomeIcon, PeopleIcon } from "./Icons";
import { SectionTabs } from "./SectionTabs";

export type ArtistSection =
  | "home"
  | "drops"
  | "distribution"
  | "shows"
  | "listeners"
  | "analytics"
  | "transactions"
  | "profile"
  | "promote"
  | "curators"
  | "merch";

type Tab = { section: ArtistSection; label: string; href: string };

// Five top-level areas. Pages that share a job sit together as tabs under the
// area, so every page is one tap from its siblings instead of one flat row of
// eight links.
const NAV_ITEMS: {
  key: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  sections: ArtistSection[];
  tabs: Tab[];
}[] = [
  {
    key: "home",
    label: "Home",
    href: "/artist/dashboard",
    icon: HomeIcon,
    sections: ["home"],
    tabs: [],
  },
  {
    key: "releases",
    label: "Releases",
    href: "/artist/drops",
    icon: Disc3,
    sections: ["drops", "distribution"],
    tabs: [
      { section: "drops", label: "Catalogue", href: "/artist/drops" },
      { section: "distribution", label: "Distribution", href: "/artist/distribution" },
    ],
  },
  {
    key: "promote",
    label: "Promote",
    href: "/artist/promote",
    icon: Megaphone,
    sections: ["promote", "curators"],
    tabs: [
      { section: "promote", label: "Promote", href: "/artist/promote" },
      { section: "curators", label: "Curators", href: "/artist/curators" },
    ],
  },
  {
    key: "audience",
    label: "Audience",
    href: "/artist/listeners",
    icon: PeopleIcon,
    sections: ["listeners", "shows"],
    tabs: [
      { section: "listeners", label: "Listeners", href: "/artist/listeners" },
      { section: "shows", label: "Shows", href: "/artist/shows" },
    ],
  },
  {
    key: "money",
    label: "Money",
    href: "/artist/transactions",
    icon: Banknote,
    sections: ["transactions", "analytics", "merch"],
    tabs: [
      { section: "transactions", label: "Wallet", href: "/artist/transactions" },
      { section: "analytics", label: "Analytics", href: "/artist/analytics" },
      { section: "merch", label: "Merch", href: "/artist/merch" },
    ],
  },
];

export function ArtistShell({
  active,
  artistName,
  avatarUrl,
  artistId,
  children,
}: {
  active: ArtistSection;
  artistName: string;
  avatarUrl: string | null;
  artistId: string;
  children: React.ReactNode;
}) {
  const currentGroup = NAV_ITEMS.find((item) => item.sections.includes(active));

  return (
    <>
      <nav className="hidden items-center justify-between border-b border-line px-5 py-3 sm:flex sm:px-8">
        <div className="flex items-center gap-8">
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
          <div className="flex items-center gap-6">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className={`border-b-2 pb-1 text-sm font-medium transition-colors ${
                  item.sections.includes(active)
                    ? "border-accent text-paper"
                    : "border-transparent text-muted hover:text-paper"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-4">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-full border border-line-strong text-muted"
            aria-hidden
          >
            <Bell className="h-4 w-4" />
          </span>
          <Link
            href="/artist/profile"
            className="flex items-center gap-2 rounded-full border border-line-strong py-1 pl-1 pr-3"
          >
            <Avatar src={avatarUrl} seed={artistId} alt={artistName} size={28} />
            <span className="block max-w-[120px] truncate text-sm font-medium">{artistName}</span>
            <span className="text-xs text-muted">›</span>
          </Link>
        </div>
      </nav>

      <nav className="flex items-center justify-between border-b border-line px-5 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:hidden">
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
        <div className="flex items-center gap-3">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-full border border-line-strong text-muted"
            aria-hidden
          >
            <Bell className="h-4 w-4" />
          </span>
          <Link
            href="/artist/profile"
            aria-label="Profile"
            aria-current={active === "profile" ? "page" : undefined}
            className={`rounded-full ${active === "profile" ? "ring-2 ring-accent" : ""}`}
          >
            <Avatar src={avatarUrl} seed={artistId} alt={artistName} size={32} />
          </Link>
        </div>
      </nav>

      {currentGroup && currentGroup.tabs.length > 0 && (
        <SectionTabs
          label={`${currentGroup.label} sections`}
          activeKey={active}
          tabs={currentGroup.tabs.map((t) => ({ key: t.section, label: t.label, href: t.href }))}
          className="px-5 sm:px-8"
        />
      )}

      <div className="pb-[calc(4.25rem+env(safe-area-inset-bottom))] sm:pb-0">{children}</div>

      {/* Bottom tab bar: sized for comfortable one-handed thumb reach --
          24px icons and a min ~64px tap target per item (well above the
          44px/48px touch-target minimums), plus the home-indicator safe
          area on notched devices so it never gets crowded by the OS. */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              href={item.href}
              className={`flex flex-1 flex-col items-center justify-center gap-1 py-3 text-[11px] font-bold ${
                item.sections.includes(active) ? "text-accent" : "text-muted"
              }`}
            >
              <Icon className="h-6 w-6" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
