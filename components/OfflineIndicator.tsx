"use client";

import { useEffect, useState } from "react";

// Shows a small banner when the browser goes offline, so fans know
// playback may be limited to cached tracks.
export function OfflineIndicator() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOffline(!navigator.onLine);
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="fixed bottom-20 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[#ff4d6d] px-4 py-2 text-xs font-bold text-white shadow-lg">
      You&apos;re offline — only saved tracks will play
    </div>
  );
}
