"use client";

import { SupportRequestRow } from "./SupportRequestRow";
import { AudioChangeRequestRow } from "./AudioChangeRequestRow";
import { SectionTabs } from "@/components/SectionTabs";

export type SupportTabItem =
  | {
      kind: "support";
      id: string;
      fanPhone: string;
      fanEmail: string | null;
      dropTitle: string | null;
      message: string;
      createdAt: string;
      resolved: boolean;
    }
  | {
      kind: "audio";
      id: string;
      artistName: string;
      dropTitle: string;
      trackTitle: string;
      reason: string;
      createdAt: string;
      previewUrl: string | null;
      liveUrl: string | null;
      status: "pending" | "approved" | "rejected" | "cancelled";
    };

type Bucket = "new" | "unresolved" | "resolved";

const TABS: { key: Bucket; label: string; emptyText: string }[] = [
  { key: "new", label: "New", emptyText: "Nothing new." },
  { key: "unresolved", label: "Unresolved", emptyText: "Nothing lingering." },
  { key: "resolved", label: "Resolved", emptyText: "Nothing resolved yet." },
];

export function SupportTabs({
  activeTab,
  fresh,
  lingering,
  decided,
}: {
  activeTab: Bucket;
  fresh: SupportTabItem[];
  lingering: SupportTabItem[];
  decided: SupportTabItem[];
}) {
  const items: Record<Bucket, SupportTabItem[]> = {
    new: fresh,
    unresolved: lingering,
    resolved: decided,
  };
  const current = items[activeTab];

  return (
    <div>
      <SectionTabs
        label="Support requests"
        activeKey={activeTab}
        tabs={TABS.map((tab) => ({
          key: tab.key,
          label: tab.label,
          href: `/admin/support?tab=${tab.key}`,
          count: items[tab.key].length,
        }))}
        className="mb-6"
      />

      <div>
        {current.length === 0 ? (
          <p className="text-sm text-muted">
            {TABS.find((t) => t.key === activeTab)?.emptyText}
          </p>
        ) : (
          <div className="rounded-xl border border-line px-4">
            {current.map((item) =>
              item.kind === "support" ? (
                <SupportRequestRow
                  key={item.id}
                  id={item.id}
                  fanPhone={item.fanPhone}
                  fanEmail={item.fanEmail}
                  dropTitle={item.dropTitle}
                  message={item.message}
                  createdAt={item.createdAt}
                  resolved={item.resolved}
                />
              ) : (
                <AudioChangeRequestRow
                  key={item.id}
                  id={item.id}
                  artistName={item.artistName}
                  dropTitle={item.dropTitle}
                  trackTitle={item.trackTitle}
                  reason={item.reason}
                  createdAt={item.createdAt}
                  previewUrl={item.previewUrl}
                  liveUrl={item.liveUrl}
                  status={item.status}
                />
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}
