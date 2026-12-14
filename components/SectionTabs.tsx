import Link from "next/link";

// The one tab style for every app (artist, admin, fan). Underline, not boxed:
// the active tab is the accent-underlined one, and inactive tabs stay muted.
// Use it for sibling pages under one area, and for view switches on a page.
export type SectionTab = {
  key: string;
  label: string;
  href: string;
  // Optional count shown after the label (for example, open support tickets).
  count?: number;
};

export function SectionTabs({
  label,
  tabs,
  activeKey,
  className = "",
}: {
  label: string;
  tabs: SectionTab[];
  activeKey: string;
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={`flex gap-6 overflow-x-auto border-b border-line ${className}`}
    >
      {tabs.map((tab) => {
        const current = tab.key === activeKey;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={current ? "page" : undefined}
            className={`flex items-center gap-2 whitespace-nowrap border-b-2 py-3 text-sm font-medium transition-colors ${
              current
                ? "border-accent text-paper"
                : "border-transparent text-muted hover:text-paper"
            }`}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                  tab.count > 0 ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted"
                }`}
              >
                {tab.count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
