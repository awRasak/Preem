"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Search } from "lucide-react";
import { artworkFallback } from "@/lib/placeholder";

type Suggestion = {
  type: "artist" | "drop" | "track";
  id: string;
  name: string;
  artistName?: string;
  dropTitle?: string;
  avatarUrl?: string | null;
  artworkUrl?: string | null;
  href: string;
};

// Debounced search autocomplete. Fetches suggestions from /api/fans/search/suggest
// and shows a dropdown below the input. Clicking a suggestion navigates to it.
export function SearchAutocomplete({
  placeholder = "Search artists or songs…",
  className = "",
}: {
  placeholder?: string;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (query.trim().length < 2) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSuggestions([]);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpen(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/fans/search/suggest?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const body = await res.json();
          const all: Suggestion[] = [
            ...body.artists.map((a: Suggestion) => ({ ...a, type: "artist" as const })),
            ...body.drops.map((d: Suggestion) => ({ ...d, type: "drop" as const })),
            ...body.tracks.map((t: Suggestion) => ({ ...t, type: "track" as const })),
          ];
          setSuggestions(all);
          setOpen(all.length > 0);
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  // Close dropdown on outside click.
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const typeLabel = (type: string) => {
    if (type === "artist") return "Artist";
    if (type === "drop") return "Drop";
    return "Song";
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          placeholder={placeholder}
          className="w-full rounded-full border border-input-border bg-surface-2 pl-9 pr-3.5 py-1.5 text-[13px] text-paper placeholder:text-muted focus:border-accent"
        />
        {loading && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">…</span>
        )}
      </div>

      {open && suggestions.length > 0 && (
        <div className="absolute top-full left-0 right-0 z-50 mt-2 max-h-80 overflow-y-auto rounded-xl border border-line bg-surface shadow-lg">
          {suggestions.map((s) => (
            <Link
              key={`${s.type}-${s.id}`}
              href={s.href}
              onClick={() => {
                setOpen(false);
                setQuery("");
              }}
              className="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-surface-2"
            >
              <div className="relative h-8 w-8 flex-shrink-0 overflow-hidden rounded-md bg-surface-2">
                {s.type === "artist" ? (
                  s.avatarUrl ? (
                    <Image src={s.avatarUrl} alt={s.name} fill className="object-cover" sizes="32px" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[10px] font-bold text-muted">
                      {s.name.charAt(0)}
                    </div>
                  )
                ) : (
                  <Image
                    src={s.artworkUrl || artworkFallback(s.id)}
                    alt={s.name}
                    fill
                    className="object-cover"
                    sizes="32px"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{s.name}</div>
                <div className="truncate text-[11px] text-muted">
                  {typeLabel(s.type)}
                  {s.artistName ? ` · ${s.artistName}` : ""}
                  {s.dropTitle ? ` · ${s.dropTitle}` : ""}
                </div>
              </div>
            </Link>
          ))}
          <Link
            href={`/fans/search?q=${encodeURIComponent(query.trim())}`}
            onClick={() => setOpen(false)}
            className="block px-3 py-2 text-center text-xs font-bold text-accent hover:bg-surface-2"
          >
            See all results →
          </Link>
        </div>
      )}
    </div>
  );
}
