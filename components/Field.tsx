"use client";

import { useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { EyeIcon, EyeOffIcon } from "./Icons";

export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="mb-4 block">
      <span className="mb-1.5 block text-[11px] font-bold text-muted">
        {label}
      </span>
      {children}
    </label>
  );
}

// text-base (16px), not text-sm -- iOS Safari auto-zooms the page on focus
// for any text input under 16px and doesn't reliably zoom back out after
// blur, leaving the page zoomed in and the layout overflowing.
const inputClass =
  "w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper placeholder:text-muted focus:border-accent";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  const [revealed, setRevealed] = useState(false);
  if (props.type !== "password") {
    return <input {...props} className={`${inputClass} ${props.className ?? ""}`} />;
  }
  return (
    <span className="relative block">
      <input
        {...props}
        type={revealed ? "text" : "password"}
        className={`${inputClass} pr-11 ${props.className ?? ""}`}
      />
      <button
        type="button"
        aria-label={revealed ? "Hide password" : "Show password"}
        aria-pressed={revealed}
        // Keep focus in the input when the toggle is tapped.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setRevealed((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted hover:text-paper focus-visible:text-paper"
      >
        {revealed ? <EyeOffIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
      </button>
    </span>
  );
}

export function Textarea(
  props: TextareaHTMLAttributes<HTMLTextAreaElement>,
) {
  return (
    <textarea {...props} className={`${inputClass} ${props.className ?? ""}`} />
  );
}
