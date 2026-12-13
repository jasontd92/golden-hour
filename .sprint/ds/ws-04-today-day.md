# WS4 — Today, day view and day actions

Audit items 8, 10, 22, 23, 24, 25, 27. DESIGN.md §1 (1, 2, 3, 5, 6), §4 Day.

## Scope
- **Open-items strip (item 8).** Replace the "Sat, Mon, Tue … not logged" sentence with a compact strip of the last seven days' marks (weekday letter + `Mark`), placed below today's header, not above it. Each open day is one tap from its fix (opens that day). Hidden when nothing is open.
- **One verb (item 10).** "Time off" is the entry on past, present and future days; "Missed", "Skip" disappear as entry labels. The sheet's first step asks the question in its title ("Why no session, Tue Dec 8?" for a past day; "Taking Wed Dec 16 off?" for a future one; implementer may refine the words, keeping them a question). Reasons stay inside the sheet.
- **State in the header (item 22).** The day's §4 state and its primary action live in the screen header's meta line or directly under it, not at the bottom of the page below empty space. Primary actions per §4: Start (today), Continue (in progress), Review (done), Log it (not logged). Only one accent-filled primary per screen.
- **Partial blocks (item 23).** A partially logged block shows its partial mark in the collapsed row and a visible "Mark done" without opening it, when marking applies (keep the existing rules for when it applies). Undo stays in place after marking.
- **Hard key (item 24).** First time a hard mark appears on phone, it is learnable: a one-line key at the foot of Today/Plan, or the mark's label shown on tap. Implementer's call; document it.
- **Where in the plan (item 25).** Today's kicker reads e.g. "Saturday · Week 2 · Leader".
- **Desktop pane (item 27).** No Start on desktop (CEO). With the verb change, the pane shows "Time off" instead of "Skip"; past days keep their Log it / Review links into the session flow.

## Acceptance criteria
1. Phone, today = a day with six unlogged sessions in the last week: the strip shows seven marks with six open rings under the header; no sentence listing weekdays.
2. Each entry to the time-off sheet on past, today and future days reads "Time off"; `grep -rn "'Missed'\|>Missed<\|'Skip'\|>Skip<" src` finds no entry labels (reason labels inside the sheet are fine).
3. The sheet title is a question naming the day.
4. On a past not-logged day at 390 × 844, "Log it" is visible without scrolling, within the header area.
5. Each day state (planned, today, in progress, done, not logged, off, rest) shows exactly one primary action matching the §4 table. Screenshot each at 390.
6. A partially logged block shows its mark and "Mark done" collapsed.
7. Today's kicker includes the week number and phase.
8. Desktop pane for today shows no Start and no Skip; screenshot at 1440.
9. CI green.

## Files
`src/lib/features/today/*`, `src/lib/features/log/{DayActions,DaySheet,NotLogged}.svelte`, `src/routes/+page.svelte` (phone section), `src/routes/day/[date]/+page.svelte`, `src/lib/domain/time-off.ts` only for labels, related e2e (`today`, `log`, `mark-done`, `late-note` …).

## Risks
- `dayState` semantics belong to WS6; use the states that exist. If you need "in progress" today, coordinate via the PM, don't change `dayState` here.
- WS7 also touches `src/routes/+page.svelte` (desk section). Keep edits to the phone section.
