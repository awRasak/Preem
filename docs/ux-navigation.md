# Navigation and layout rule (artist, admin, fan)

This rule applies to every app surface: the artist app, the admin app, and the
fan app. Read it before adding a page, a menu item, or a section.

## 1. Five top-level areas, at most

Each app has at most five top-level areas in its menu and on the mobile bottom
bar. Adding a sixth means merging two areas first.

- Artist: Home, Releases, Promote, Audience, Money (+ Profile on mobile)
- Admin: Home, Catalogue, Audience, Money, Settings
- Fan: Music, Tickets, Merch (the fan app is one page with views, not a menu)

## 2. Sibling pages are tabs under their area

Pages that do the same job sit together as tabs under one area. A tab bar
appears directly under the top menu whenever the current page belongs to an
area with more than one page. Do not add a sibling page as a flat menu item.

## 3. Long pages use view tabs, not stacked sections

A page with more than three sections (or with one section the artist is most
likely to miss) splits into views with `SectionTabs`. Views are selected with a
`?view=` query parameter, so every view is a link that can be shared, bookmarked,
and reloaded. The page renders only the selected view.

## 4. One tab style everywhere

Use `components/SectionTabs.tsx`. Do not write new tab markup. The style is
underline: the active tab has an accent underline and paper-coloured text,
inactive tabs are muted. Do not use boxed or segmented controls for tabs.

## 5. Nothing blocking is hidden

Any page that can be blocked by missing data shows a "Needs attention" list
near the top, above the fold, with each item linking to its fix. A single popup
or a single card is not enough, because a popup appears once and a card can
sit below the fold. The artist dashboard is the reference implementation
(`app/artist/dashboard/NeedsAttention.tsx`).

## 6. Counts stay visible

When a tab or menu item has a live count (open tickets, orders waiting to
ship), show the count on the tab itself. A zero count is dimmed, never hidden,
because a vanishing item reads as broken.

## 7. Mobile mirrors desktop

The mobile bottom bar shows the same top-level areas as the desktop menu, in
the same order. Do not add a "More" sheet that hides areas. If an area does not
fit, merge it (rule 1).

## 8. Shared vocabulary

Use these words in visible copy, across all apps:

| Use | Not |
| --- | --- |
| release | drop, song (when the thing is a release) |
| followers | following (for artist followers) |
| listeners | (only for the admin list of all fans) |
| pin to top | feature |
| story card | promo card |

## 9. Checks before merging a navigation change

- Every page reachable from the menu or a tab bar.
- Each area highlights correctly on each of its pages, including sub-routes.
- A view tab keeps working with its query parameter, reload included.
- Lint, types, and tests pass.
- The screenshot on desktop and on a phone width shows the same areas in the
  same order.
