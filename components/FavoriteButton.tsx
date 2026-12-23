"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";

// Heart toggle button for a track. Optimistic UI: flips immediately,
// syncs with the server in the background. If the server call fails, reverts.
export function FavoriteButton({
  trackId,
  size = "sm",
}: {
  trackId: string;
  size?: "sm" | "md";
}) {
  const [favorited, setFavorited] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/fans/favorites")
      .then((r) => r.json())
      .then((body) => {
        if (Array.isArray(body.favorites)) {
          setFavorited(body.favorites.includes(trackId));
        }
      })
      .catch(() => {});
  }, [trackId]);

  async function toggle(e: React.MouseEvent) {
    e.stopPropagation();
    if (loading) return;
    setLoading(true);
    const wasFavorited = favorited;
    setFavorited(!wasFavorited);
    try {
      const res = await fetch("/api/fans/favorites", {
        method: wasFavorited ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackId }),
      });
      if (!res.ok) {
        setFavorited(wasFavorited); // revert
      }
    } catch {
      setFavorited(wasFavorited); // revert
    } finally {
      setLoading(false);
    }
  }

  const sizeClass = size === "md" ? "h-5 w-5" : "h-4 w-4";

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={loading}
      aria-label={favorited ? "Remove from favorites" : "Add to favorites"}
      className={`flex items-center justify-center transition-colors ${loading ? "opacity-50" : ""}`}
    >
      <Heart
        className={`${sizeClass} ${favorited ? "fill-[#ff4d6d] text-[#ff4d6d]" : "text-muted hover:text-[#ff4d6d]"}`}
      />
    </button>
  );
}
