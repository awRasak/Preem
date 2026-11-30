# Preem Design System

Source of truth: `app/globals.css` (Tailwind v4 `@theme`) + `app/layout.tsx` (fonts). Tokens are exposed as Tailwind utilities (`bg-surface`, `text-paper`, `p-sp-3`, `rounded-panel`, etc.) and as CSS variables. There is no `tailwind.config` file — Tailwind v4 is configured in CSS.

## Brand direction

- **Name:** Preem. **Tagline:** "Sell your music direct to fans in Nigeria."
- **Tone:** Dark, music-first, direct-to-fan, Nigerian naira pricing. Confident, concise, no jargon.
- **Logo use:** "Preem" wordmark in Plakat (Extra Bold display). Accent orange `#ff6b39` is the brand color; never recolor the logo.
- **Must not change:** dark color scheme (`color-scheme: dark`), the `#ff6b39` accent, the ES Klarheit font family, the "direct to fan / keep 80%" value prop, naira-first pricing. The page background gradient image (`/background-gradient.jpg`) is part of the brand.

## Tokens

### Colors (dark only — single mode)

| Token | Hex / value | Use |
|---|---|---|
| `bg` | `#0e0d12` | Page background |
| `surface` | `#16141d` | Panels, cards, modals |
| `surface-2` | `#201d28` | Inputs, secondary surfaces |
| `card` | alias of `surface` | Cards (same color as surfaces) |
| `accent` | `#ff6b39` | Primary CTA, links, focus |
| `accent-light` | `#ffab8a` | Hover/secondary accent |
| `accent-dim` | `#8c4222` | Reserved for decorative shadows only — not focus rings |
| `paper` | `#f5f4f7` | Primary text |
| `muted` | `#8b889a` | Secondary text, labels (passes 4.5:1 on all backgrounds) |
| `line` | `rgba(245,244,247,0.09)` | Dividers, low-emphasis borders |
| `line-strong` | `rgba(245,244,247,0.2)` | Strong borders |
| `input-border` | `rgba(245,244,247,0.35)` | Input borders (>=3:1) |
| `dot-red` | `#ff4d6d` | Error / danger (the only error red) |
| `dot-green` | `#34d399` | Success / live |
| `dot-yellow` | `#fbbf24` | Warning / pending |
| `dot-purple` | `#c084fc` | Info / accent secondary (lightened for small text) |

### Fonts

- **Sans (body/UI):** ES Klarheit Grotesk (400/500/700) → `--font-sans` → `font-sans`.
- **Display (headings/CTAs):** ES Klarheit Plakat Extra Bold (700–900) → `--font-plakat` → `font-plakat`.
- **Mono:** system monospace → `font-mono`. Used for references, codes, amounts.

### Type sizes

Tailwind defaults. Display headings use `font-plakat` + `font-weight: 800` (h1) / 700 (h2). Body text is `text-sm` (14px) for UI, `text-base` (16px) for inputs, `text-xs` (12px) for meta.

### Spacing (8px-based scale)

| Token | Value |
|---|---|
| `sp-1` | 8px |
| `sp-2` | 16px |
| `sp-3` | 24px |
| `sp-4` | 32px |
| `sp-5` | 40px |
| `sp-6` | 48px |
| `sp-8` | 64px |

Exposed as `p-sp-*`, `gap-sp-*`, `mt-sp-*`, etc. and CSS vars `--spacing-sp-*`. `--spacing-pad-x: sp-4`, `--spacing-pad-y: sp-3`, `--spacing-gap: sp-3`.

### Corners

- `rounded-ctl` = 6px — inputs, badges, controls.
- `rounded-panel` = 10px — cards, panels, dialogs.
- `rounded-2xl` — bottom-sheet tops.
- `rounded-full` — pills (buttons, avatars).

Do not mix in the old 8px/12px values for the same roles.

### Shadows and depth

- `line` for dividers; `line-strong` for stronger borders.
- `card-inset-glow`: `inset 0 0 40px 6px rgba(0,0,0,0.55)` — card edge blend.
- `shadow-xl` / overlays only for elevated surfaces. Avoid glowing borders and gradients on every surface.
- Glass pill: layered shadows (see `.glass-pill` in `globals.css`).

### Motion

- Transitions: `duration-150` (buttons), `duration-200` (cards), `duration-300` (sheets/dialogs).
- Easing: `ease-out` for entrances, `ease-in` for exits.
- Animations: `marquee`, `sheet-up`, `confetti-fall`.
- **Reduced motion:** persistent/entrance motion is opt-in under `@media (prefers-reduced-motion: no-preference)`; reduced-motion users get the final static state. Spinners/pulses use Tailwind's `motion-safe:` variant.
- **Hover scaling:** gated by `@media (hover: hover)` *and* reduced-motion preference. Press feedback is gated by reduced-motion preference only.
- Touch targets: aim for approximately 44×44px on controls.

## Components

### Button (`components/Button.tsx`)

- Variants: `primary` (accent bg, dark text), `outline` (transparent, `border-line-strong`, paper text).
- Shape: pill (`rounded-full`), `px-6 py-3`, `text-sm font-bold font-plakat`.
- States: hover opacity-90 + hover-only scale; active scale; disabled opacity-50 + pointer-events-none.
- Renders as `<button>`, `<Link>`, or plain `<a>` for same-page hashes.

### Inputs (`components/Field.tsx`)

- `Input`, `Textarea`, `Field` (label wrapper).
- Rounded control corners, `border-input-border`, `bg-surface`, `text-paper`.
- Keyboard focus uses the global solid accent outline; input border turns accent on focus.

### Cards

- `DropCard`, `ShowCard`, `ArtistCircle`. Use `card-inset-glow`, `rounded-panel`, `border-line`, `bg-card` (alias of `surface`).

### Sheets & Dialogs

- Bottom sheets: slide up via `.sheet-up`, `rounded-2xl` top corners.
- Dialogs: centered, `rounded-panel`, `border-line-strong`, `bg-surface`, `shadow-xl`, backdrop `bg-black/70 backdrop-blur-sm`.
- All dialogs use `lib/use-dialog-a11y.ts`: focus trap, Escape, scroll lock, focus restore, inert background. Popovers opt out of scroll lock/inert.

### Status chips (`components/Badge.tsx`)

- Statuses: `live` (green), `pending` (yellow), `closed` (muted), `failed` (`dot-red`).
- Shape: `rounded-full`, `text-[11px]`, uppercase. Pair status colours with text labels.

### Player & Navigation

- `PlayerBar`: fixed bottom, `bg-surface/95 backdrop-blur`, safe-area-inset-bottom. Now Playing / Queue are full-screen overlays.
- `Nav`: top bar with hamburger drawer on mobile, inline on desktop. Uses safe-area-inset.
- `AdminShell`: sidebar on desktop, bottom tab bar on mobile.

### Loading / Empty / Error / Disabled states

- Loading: `Loader` / spinner (motion-safe), shaped placeholders where skeletons are used.
- Empty: muted text `text-sm text-muted`; suggest a next step.
- Error: `text-dot-red` only.
- Disabled: `disabled:opacity-50 disabled:pointer-events-none`.

## Source of truth

- `app/globals.css` — Tailwind v4 `@theme inline` defines color, spacing, radius, font tokens; custom classes and motion preferences live here.
- `app/layout.tsx` — font loading (ES Klarheit, ES Klarheit Plakat).
- `components/Button.tsx`, `components/Badge.tsx`, `components/Field.tsx` — canonical component implementations.
- `lib/use-dialog-a11y.ts` — canonical dialog accessibility hook.

## Do not change

- Dark color scheme (no light mode exists).
- `#ff6b39` accent color.
- ES Klarheit font family.
- Naira-first pricing display.
- "Direct to fan / keep 80%" value proposition.
- Page background gradient image.
