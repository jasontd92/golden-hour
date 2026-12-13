# WS3 — Navigation and search

Audit items 13, 14, 15, 16. DESIGN.md §3.

## Scope
- **Names.** Phone tabs: Today, Plan, Progress (Week becomes Plan; its route can stay `/week` or move, implementer's call, with a redirect if it moves). Desktop nav: Plan, Progress. Today has no desktop tab because it is Plan's default selection (§3 table); log this as a DESIGN.md refinement so the "identical labels" rule says "identical labels for the destinations both devices have".
- **Active tab** is marked by more than weight: an indicator or filled icons. Tab bar items get icons + labels (simple inline SVGs, no icon font).
- **Pushed screens** (day, progress detail and lists, Rules, Sync) have a back control at the top left, via `ScreenHeader`. The tab bar on a pushed screen highlights its parent tab (day → Plan; progress/* → Progress; Rules → Plan; Sync → none or Today, implementer's call, document it).
- **Search** is a field with a magnifier icon, in the same place on every screen that offers it. On phone, it no longer floats absolutely over the header text; put it in the header's trailing slot. Plan scope on Today/Plan, history scope on Progress (as today). Results keep keyboard behaviour.
- **Session mode** stays tab-bar-free (unchanged).

## Acceptance criteria
1. At 390 px every non-session screen shows the tab bar with Today / Plan / Progress, icons, and a visible active indicator on the right tab, including on pushed screens (screenshots: Today, Week, Day, Progress, a benchmark detail, Rules, Sync).
2. At 1440 px desktop nav reads Plan / Progress with the same active treatment.
3. Every pushed screen has a top-left back control that returns to the previous screen (e2e: open a day from Plan, back returns to Plan).
4. Search renders as an icon + field in the header on Today, Plan and Progress (phone) and in the nav bar (desktop); typing "Fran" lists results; Enter opens the first.
5. Nothing overlaps the screen title at 390 × 844 or at 320 px width.
6. CI green.

## Files
`src/lib/ui/TabBar.svelte`, `DeskNav.svelte`, `src/routes/+layout.svelte`, `src/lib/features/search/*`, route pages that need back targets (only their header usage; feature bodies belong to other chunks), e2e specs for nav.

## Risks
- Conflicts with WS4 on `src/routes/+page.svelte` and day route: limit edits there to the header/back wiring.
