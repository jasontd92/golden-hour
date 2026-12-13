# WS5 — Logging flow

Audit items 11, 17, 18, 19, 20, 21. DESIGN.md §1 (8, 9), §3 Session mode, §4 Sync, §8.

## Scope
- **Finish stays put (item 17).** A Finish control sits top right for the whole session: every set step, saved set, rest, the session step and the saved session. Before the session is saved it finishes early (current behaviour); once saved it returns to Today. It never disappears between steps.
- **Disabled Save (item 11).** Uses the shared disabled-primary look (WS2) and says why when it isn't obvious ("Pick an RPE", "Enter a time").
- **Effort scale (item 18).** Per-set effort wraps 2 × 5 at ≥44 px (WS2's `Segmented`); verify here.
- **One title (item 19).** Header carries the step position ("Shoulder press · 1 of 3", "Session"); the body does not repeat the session title on the session step. Implementer decides what the session step's big element is (e.g. the score field or timer) so the screen still has one focal number.
- **Sync glyph (item 20).** Replace the "Offline"/"Not synced" text line with the §4 sync glyph in the header (muted; `--attention` when sync failed), linking to Sync.
- **Rest (item 21).** The rest countdown shows its progress as a ring or bar and the next set's load under it. Overrun stays muted.
- **Interval timer.** Running = accent and largest; finished = `--text-primary`. Check it matches §8.

## Acceptance criteria
1. Screenshots at 390 of: set step, saved set with rest, session step (timer, then score, then RPE), saved session: Finish is in the same top-right spot in all of them.
2. Tapping Finish before save runs finish-early; after save it returns to Today (e2e).
3. Save with no RPE shows a glass/muted button and a reason line.
4. Session step shows the session title once.
5. Offline (Playwright `context.setOffline(true)`) shows the sync glyph, not a word, and the glyph links to Sync.
6. Rest shows a progress indicator and the next load.
7. Effort buttons ≥44 px wide at 390.
8. CI green.

## Files
`src/lib/features/log/{LogSet,IntervalTimer}.svelte`, `flow.svelte.ts` only if Finish-after-save needs it, log e2e specs.

## Risks
- WS9 (run fields) edits the session step after this chunk. Keep the session-step markup tidy so fields can be added.
