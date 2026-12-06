"use client";

import { useEffect, useRef } from "react";

// Reusable accessibility + scroll-lock helper for modal dialogs/sheets.
// - Locks body scroll while open.
// - Closes on Escape (unless `disableEscape`).
// - Restores focus to the previously focused element on close.
// - Traps Tab/Shift+Tab within the container ref.
export function useDialogA11y({
  open,
  onClose,
  disableEscape = false,
  lockScroll = true,
  inertBackground = true,
}: {
  open: boolean;
  onClose: () => void;
  disableEscape?: boolean;
  lockScroll?: boolean;
  inertBackground?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = (document.activeElement as HTMLElement) ?? null;

    const originalOverflow = document.body.style.overflow;
    if (lockScroll) document.body.style.overflow = "hidden";

    // Mark background content inert so screen readers / keyboard users
    // can't reach it while the dialog is open. Restored on cleanup.
    const modalContainer = containerRef.current;
    const inerted: Element[] = [];
    if (inertBackground && modalContainer) {
      for (const child of Array.from(document.body.children)) {
        if (child === modalContainer || child.contains(modalContainer)) continue;
        if (child.hasAttribute("inert")) continue;
        child.setAttribute("inert", "");
        inerted.push(child);
      }
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !disableEscape) {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const container = containerRef.current;
      if (!container) return;
      const focusable = container.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    // Initial focus only when the dialog opens.
    const container = containerRef.current;
    if (container) {
      const first = container.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      first?.focus();
    }

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (lockScroll) document.body.style.overflow = originalOverflow;
      for (const el of inerted) el.removeAttribute("inert");
      previousFocus.current?.focus?.();
    };
  }, [open, disableEscape, lockScroll, inertBackground]);

  return containerRef;
}
