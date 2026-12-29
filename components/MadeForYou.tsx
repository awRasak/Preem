"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { artworkFallback } from "@/lib/placeholder";
import { dropPath } from "@/lib/slug";

type Rec = {
  id: string;
  title: string;
  artistName: string;
  artistId: string;
  artworkUrl: string | null;
  href: string;
};

export function MadeForYou() {
  const [recs, setRecs] = useState<Rec[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/fans/recommendations")
      .then((r) => r.json())
      .then((body) => {
        setRecs(body.drops ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading || recs.length === 0) return null;

  return (
    <section className="mb-10">
      <h2 className="mb-4 text-lg font-bold">Made for you</h2>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {recs.map((r) => (
          <Link key={r.id} href={r.href} prefetch={false} className="group block">
            <div className="relative aspect-square overflow-hidden rounded-xl bg-surface-2">
              <Image
                src={r.artworkUrl || artworkFallback(r.id)}
                alt={r.title}
                fill
                className="object-cover transition-transform group-hover:scale-105"
                sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 25vw"
              />
            </div>
            <div className="mt-2">
              <div className="truncate text-sm font-medium">{r.title}</div>
              <div className="truncate text-xs text-muted">{r.artistName}</div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
