# WS7 — Desktop plan

Audit items 6, 26, 28, 29. DESIGN.md §3 (desktop), §4, §5.

## Scope
- **Record visible on the grid (item 6).** Each past day cell shows its §4 mark: done (check), in progress/partial, not logged (open ring), off (reason). Future planned days show nothing. The "Logged" swatch and its key go; the key lists the marks actually used (hard, done, partial, not logged, off), each ≥3:1.
- **Today cell (item 26).** Today's cell shows its session label, not an empty outlined pill; the today outline is `--accent`.
- **Cell content (item 28).** With hard dots now `--effort`, review the grid's density: a cell shows effort mark + label (+ state mark for past days). If the dot field still dominates, the implementer may show the session's short type instead; document the choice with screenshots.
- **1024 px (item 29).** Cell labels may wrap to two lines so nothing truncates at 1024 with the pane open; row height grows as needed; the grid scrolls inside its region if it outgrows the viewport. Fallback if two-line cells fail visually: the pane overlays the grid below 1280 px; give the reason in the PR.
- **Pane.** No Start (CEO). "Today" return link uses the quiet button. Uses `ScreenHeader` nested.

## Acceptance criteria
1. At 1440 and 1024, a grid seeded with done, partial, not-logged and off days shows the right mark in each; future days show none. Screenshots.
2. No cell label truncates at 1024 × 768 with the pane open (the existing no-truncation e2e extends to 1024 with the pane open).
3. Today's cell shows its label.
4. The key shows only marks in use, no swatch.
5. Keyboard navigation (arrows, Escape) still works (existing desktop e2e).
6. CI green.

## Files
`src/lib/features/plan/{Plan,WeekSummary}.svelte`, `src/lib/domain/plan-grid.ts` if needed, `src/routes/+page.svelte` (desk section only), `e2e/plan.desktop.e2e.ts`.

## Risks
- Depends on WS6's state definitions; start after WS6 merges.

## Carried in from verifiers
- (WS3 verify, Medium) The desktop nav bar and its search field span the full width on / and /progress but sit inside the centred 430 px column on /week, /day, /rules, /sync and progress detail/list pages, so search moves (§1.8, §3 "same place on every screen"). On desktop, the nav and search stay full-width at the same position on every page; only page content may use the centred column.
