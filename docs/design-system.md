# Preem Design System

Source of truth: `app/globals.css` (Tailwind v4 `@theme`) + `app/layout.tsx` (fonts). Tokens are exposed as Tailwind utilities (`bg-surface`, `text-paper`, `p-sp-3`, `rounded-panel`, etc.) and as CSS variables.

## Brand direction
- **Name:** Preem. **Tagline:** "Sell your music direct to fans in Nigeria."
- **Tone:** Dark, music-first, direct-to-fan, Nigerian naira pricing. Confident, concise, no jargon.
- **Logo use:** "Preem" wordmark in Plakat (Extra Bold display). Accent orange `#ff6b39` is the brand color; never recolor the logo.
- **Must not change:** dark color scheme (`color-scheme: dark`), the `#ff6b39` accent, the ES Klarheit font family, the "direct to fan / keep 80%" value prop, naira-first pricing. The page background gradient image (`/background-gradient.jpg`) is part of the brand.

## Tokens

### Colors (dark only - single mode)
| Token | Hex / value | Use |
|---|---|---|
| `bg` | `#0e0d12` | Page background |
| `surface` | `#16141d` | Panels, cards, modals |
| `surface-2` | `#201d28` | Inputs, secondary surfaces |
| `card` | `#16141c` | Card backgrounds |
| `accent` | `#ff6b39` | Primary CTA, links, focus |
| `accent-light` | `#ffab8a` | Hover/secondary accent |
| `accent-dim` | `#8c4222` | Focus ring shadow |
| `paper` | `#f5f4f7` | Primary text |
| `muted` | `#8b889a` | Secondary text, labels |
| `line` | `rgba(245,244,247,0.09)` | Borders, dividers |
| `line-strong` | `rgba(245,244,247,0.2)` | Strong borders |
| `dot-red` | `#ff4d6d` | Error / danger |
| `dot-green` | `#34d399` | Success / live |
| `dot-yellow` | `#fbbf24` | Warning / pending |
| `dot-purple` | `#a855f7` | Info / accent secondary |

### Fonts
- **Sans (body/UI):** ES Klarheit Grotesk (400/500/700) -> `--font-sans` -> `font-sans`.
- **Display (headings/CTAs):** ES Klarheit Plakat Extra Bold (700-900) -> `--font-plakat` -> `font-plakat`.
- **Mono:** system monospace -> `font-mono`. Used for references, codes, amounts.

### Type sizes
Tailwind defaults. Display headings use `font-plakat` + `font-weight: 800` (h1) / 700 (h2). Body text is `text-sm` (14px) for UI, `text-base` (16px) for inputs, `text-xs` (12px) for meta. Minimum tappable text 11px.

### Spacing (7px-based scale)
| Token | Value |
|---|---|
| `sp-1` | 7px |
| `sp-2` | 14px |
| `sp-3` | 22px |
| `sp-4` | 29px |
| `sp-5` | 36px |
| `sp-6` | 43px |
| `sp-8` | 59px |

Exposed as `p-sp-*`, `gap-sp-*`, `mt-sp-*`, etc. and CSS vars `--spacing-sp-*`. `--spacing-pad-x: sp-4`, `--spacing-pad-y: sp-3`, `--spacing-gap: sp-3`.

### Corners
- `rounded-panel` = 10px (cards, panels, dialogs)
- `rounded-ctl` = 6px (controls, inputs, badges)
- `rounded-full` = pill (buttons, avatars)
- `rounded-lg` = 8px (inputs, small cards)
- `rounded-xl` = 12px (modals, large cards)

### Shadows
- `card-inset-glow`: `inset 0 0 40px 6px rgba(0,0,0,0.55)` - card edge blend.
- `shadow-xl` (Tailwind default) for modals/popovers.
- Glass pill: layered shadows (see `.glass-pill` in globals.css).

### Motion
- Transitions: `duration-150` (buttons), `duration-200` (cards), `duration-300` (drawers/modals).
- Easing: `ease-out` for entrances, `ease-in` for exits.
- Animations: `marquee`, `sheet-up` (bottom sheet slide), `confetti-fall`, `fade`.
- Hover: `hover:scale-[1.03]`, `active:scale-95`.
- Reduced motion: respect `prefers-reduced-motion` (not yet fully implemented).

## Components

### Button (`components/Button.tsx`)
- Variants: `primary` (accent bg, dark text), `outline` (transparent, border-line-strong, paper text).
- Shape: pill (`rounded-full`), `px-6 py-3`, `text-sm font-bold font-plakat`.
- States: hover opacity-90 + scale-1.03; active scale-95; disabled opacity-50 + pointer-events-none.
- Can render as `<button>` or `<Link>`/`<a>` (href prop).

### Inputs (`components/Field.tsx`)
- `Input`, `Textarea`, `Field` (label wrapper). Rounded-lg, border-line, bg-surface-2, text-paper. Focus: border-accent + ring.

### Cards
- `DropCard`, `ShowCard`, `ArtistCircle`. Use `card-inset-glow` + `rounded-xl` + `border-line` + `bg-card`. Aspect ratios: square (show), 4:3 (event).

### Sheets & Dialogs
- Bottom sheets: slide up (`sheet-up` animation), `rounded-t-2xl`.
- Dialogs: centered, `rounded-xl`, `border-line-strong`, `bg-surface`, `max-w-sm`/`max-w-md`, backdrop `bg-black/70 backdrop-blur-sm`.
- All use `useDialogA11y` hook: focus trap, Escape, scroll lock, focus restore, inert background.

### Status chips (`components/Badge.tsx`)
- Statuses: `live` (green), `pending` (yellow), `closed` (muted), `failed` (red).
- Shape: `rounded-full`, `text-[11px]`, uppercase.

### Player & Navigation
- `PlayerBar`: fixed bottom, `bg-surface/95 backdrop-blur`, safe-area-inset-bottom. Now Playing / Queue as full-screen overlays.
- `Nav`: top bar with hamburger drawer on mobile (right-side, `w-72`), inline on desktop. Uses `safe-area-inset`.
- `AdminShell`: sidebar on desktop, bottom tab bar on mobile.

### Loading / Empty / Error / Disabled states
- Loading: `Spinner` component (xs/sm/md), inline in buttons.
- Empty: muted text `text-sm text-muted` ("No drops match your filters.").
- Error: red text `text-[#ff6b6b]` or `text-dot-red`.
- Disabled: `disabled:opacity-50 disabled:pointer-events-none`.

## Source of truth
- `app/globals.css` - Tailwind v4 `@theme inline` block defines all color, spacing, radius, font tokens. Custom CSS classes (`.card-inset-glow`, `.hero-video-fade`, etc.) live here.
- `app/layout.tsx` - font loading (ES Klarheit, ES Klarheit Plakat).
- `tailwind.config` - none (Tailwind v4 uses CSS-first config via `@theme`).
- `components/Button.tsx`, `components/Badge.tsx`, `components/Field.tsx` - canonical component implementations.
- `lib/use-dialog-a11y.ts` - canonical dialog accessibility hook.

## Do not change
- Dark color scheme (no light mode exists).
- `#ff6b39` accent color.
- ES Klarheit font family.
- Naira-first pricing display.
- "Direct to fan / keep 80%" value proposition.
- Page background gradient image.
