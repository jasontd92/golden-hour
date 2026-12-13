# WS6 — Plan (phone week) and day states

Audit items 7, 12, and the Week in-progress finding. DESIGN.md §3, §4 Day.

## Scope
- **Day states match §4.** In `src/lib/domain/time-off.ts` `dayState`:
  - Today with some sets logged and no saved session is **in progress**, not `planned`. (Today the code returns `planned`, so Week shows nothing for a started session.)
  - Decide and document how `done` is defined. Code: every planned set logged. DESIGN.md §4: session saved. Recommended: done = session saved, or every planned set logged; in progress = anything logged short of that. Record the choice in `.sprint/ds/design-refinements.md` (DESIGN.md wording follows at sprint close).
  - Keep `partly` for past days or merge it with in progress (one state, one mark), implementer's call, recorded the same way.
- **Week rows use marks (item 7).** Replace the "Not logged", "Done", "Partly done" words with `Mark` (done, partial, open, off with reason). Off days keep a muted reason label if the glyph alone is ambiguous at first sight (§1.4: learnable).
- **Step through weeks (item 12).** Previous and next controls on the phone week view, plus a way back to the current week. Weeks 1–13 (and the pre-plan state) clamp at the ends. The URL reflects the week shown (e.g. `/week?w=3`) so back/forward and search links work.
- Header keeps "Week N of 13" and the date range, and adds the phase.

## Acceptance criteria
1. Unit: `dayState` returns in progress for today with ≥1 set and no session save; done per the recorded rule; the other states are unchanged.
2. Phone Week at 390 shows marks, no status words, for a week containing done, partial, not logged, off and planned days (seed the local store in e2e). Screenshot.
3. Next/previous move between weeks; at week 1 previous is unavailable; the current-week control returns.
4. `/week?w=5` opens week 5 directly.
5. Desktop grid still renders (its marks are WS7's), and Today still works.
6. CI green.

## Files
`src/lib/domain/time-off.ts` (+ spec), `src/lib/domain/schedule.ts` (weekView), `src/lib/features/week/Week.svelte`, `src/routes/week/*`, week e2e.

## Risks
- `dayState` feeds Today, Day and desktop. Run the full unit suite and the today/log e2e.
