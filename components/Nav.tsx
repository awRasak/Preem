"use client";

import Link from "next/link";
import Image from "next/image";
import { Menu, X } from "lucide-react";
import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { useDialogA11y } from "@/lib/use-dialog-a11y";

export type NavRole = "artist" | "admin" | "fan";

const ROLE_LABEL: Record<NavRole, string> = {
  artist: "Artist",
  admin: "Admin",
  fan: "Fan",
};

const ROLE_DOT: Record<NavRole, string> = {
  artist: "bg-dot-yellow",
  admin: "bg-dot-red",
  fan: "bg-dot-green",
};

export function Nav({
  children,
  role,
  searchable = false,
}: {
  children?: ReactNode;
  role?: NavRole;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const navDialogRef = useDialogA11y({ open, onClose: () => setOpen(false) });

  // Below lg, the menu becomes a right-side drawer over the page content --
  // lock body scroll while it's open so the page underneath doesn't scroll
  // along with it.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflowY;
    document.body.style.overflowY = "hidden";
    return () => {
      document.body.style.overflowY = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // A lone nav item (the usual back link) is shown inline at every
  // viewport -- burying a single link in a hamburger drawer just hides it.
  // Counts top-level children only, so wrap multiple links in one element
  // if they must stay together.
  const singleChild = Children.count(children) <= 1;

  return (
    <>
      {/* Sticky (not fixed) below lg so it pins to the top while scrolling
          without needing every page that renders <Nav> to compensate with
          extra top padding -- sticky elements stay in normal flow. */}
      <nav className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/95 px-5 pb-4 pt-[calc(1rem+env(safe-area-inset-top))] backdrop-blur lg:static lg:bg-transparent lg:backdrop-blur-none sm:px-8">
        <div className="flex items-center gap-3">
          <Link href="/" className="block" onClick={() => setOpen(false)}>
            <Image
              src="/preem-logo.svg"
              alt="Preem"
              width={1281}
              height={303}
              className="h-6 w-auto"
              priority
            />
          </Link>
          {role && (
            <span className="flex items-center gap-1.5 rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-muted">
              <span className={`h-1.5 w-1.5 rounded-full ${ROLE_DOT[role]}`} />
              {ROLE_LABEL[role]}
            </span>
          )}
        </div>

        {children && singleChild && (
          <div className="flex items-center gap-4">
            {searchable && (
              <form action="/fans/search" method="get" className="hidden items-center lg:flex">
                <input
                  type="search"
                  name="q"
                  placeholder="Search artists or songs…"
                  className="w-48 rounded-full border border-input-border bg-transparent px-3.5 py-1.5 text-[13px] text-muted placeholder:text-muted transition-all duration-150 ease-out motion-safe:[@media(hover:hover)]:hover:scale-[1.04] hover:border-line-strong hover:bg-surface-2 hover:text-paper focus:border-accent focus:bg-surface-2 focus:text-paper xl:w-64"
                />
              </form>
            )}
            {children}
          </div>
        )}

        {children && !singleChild && (
          <>
            <div className="hidden items-center gap-4 lg:flex">
              {searchable && (
                <form action="/fans/search" method="get" className="flex items-center">
                  <input
                    type="search"
                    name="q"
                    placeholder="Search artists or songs…"
                    className="w-48 rounded-full border border-input-border bg-transparent px-3.5 py-1.5 text-[13px] text-muted placeholder:text-muted transition-all duration-150 ease-out motion-safe:[@media(hover:hover)]:hover:scale-[1.04] hover:border-line-strong hover:bg-surface-2 hover:text-paper focus:border-accent focus:bg-surface-2 focus:text-paper xl:w-64"
                  />
                </form>
              )}
              {children}
            </div>

            <button
              onClick={() => setOpen((v) => !v)}
              className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-line-strong text-sm lg:hidden"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
            >
              <Menu className="h-4 w-4" />
            </button>
          </>
        )}

        {!children && searchable && (
          <form action="/fans/search" method="get" className="hidden items-center lg:flex">
            <input
              type="search"
              name="q"
              placeholder="Search artists or songs…"
              className="w-48 rounded-full border border-input-border bg-transparent px-3.5 py-1.5 text-[13px] text-muted placeholder:text-muted transition-all duration-150 ease-out motion-safe:[@media(hover:hover)]:hover:scale-[1.04] hover:border-line-strong hover:bg-surface-2 hover:text-paper focus:border-accent focus:bg-surface-2 focus:text-paper xl:w-64"
            />
          </form>
        )}
      </nav>

      {searchable && (
        <div className="border-b border-line bg-surface/95 px-5 py-2 backdrop-blur lg:hidden">
          <form action="/fans/search" method="get" className="flex items-center gap-2">
            <input
              type="search"
              name="q"
              placeholder="Search artists or songs…"
              className="flex-1 rounded-lg border border-input-border bg-surface-2 px-3.5 py-2 text-sm text-paper placeholder:text-muted focus:border-accent"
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
      )}

      {children && !singleChild && (
        <>
          {/* Backdrop */}
          <div
            className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300 lg:hidden ${
              open ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          {/* Drawer */}
          <div
            className={`fixed inset-y-0 right-0 z-50 flex w-72 max-w-[85vw] flex-col gap-2 border-l border-line bg-surface px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] transition-transform duration-300 ease-out lg:hidden ${
              open ? "translate-x-0" : "translate-x-full"
            }`}
            onClick={() => setOpen(false)}
            ref={navDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
          >
            <button
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="mb-2 flex h-9 w-9 flex-shrink-0 items-center justify-center self-end rounded-full border border-line-strong text-sm"
            >
              <X className="h-4 w-4" />
            </button>
            {searchable && (
              <form action="/fans/search" method="get" className="mt-2">
                <input
                  type="search"
                  name="q"
                  placeholder="Search artists or songs…"
                  className="w-full rounded-lg border border-input-border bg-surface-2 px-3.5 py-2.5 text-base text-paper placeholder:text-muted focus:border-accent"
                />
              </form>
            )}
            {children}
          </div>
        </>
      )}
    </>
  );
}

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="rounded-full border border-line-strong px-3.5 py-1.5 text-center text-[13px] text-muted transition-all duration-150 ease-out motion-safe:[@media(hover:hover)]:hover:scale-[1.04] hover:border-line-strong hover:bg-surface-2 hover:text-paper motion-safe:active:scale-95"
    >
      {children}
    </Link>
  );
}
