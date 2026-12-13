# WS2 — Shared components and marks

## Scope
Build DESIGN.md §7's components in `src/lib/ui/` and replace the copies that exist today. Behaviour stays the same; this is the vocabulary later chunks compose with.

## Components
- **`Mark.svelte`** — `kind: 'hard' | 'done' | 'partial' | 'open' | 'off' | 'away' | 'conflict' | 'today'`, optional `reason` for `off` (sick, hurt, travel, other_activity, unavailable) and `label` override. Each kind has one drawing, a `role="img"` with an aria-label, and colour per §5 (`hard` = `--effort`; `done` = check in `--text-primary`; `partial` = part-filled ring; `open` = hollow ring in `--text-primary`; `off` = reason glyph, muted; `conflict` = small hollow ring, muted, with "Sources disagree"; `today` is an outline treatment a container applies, so export it as a class or wrapper, implementer's call). Marks meet 3:1 against the background. Replace `HardDot.svelte`, `ConflictMarker.svelte`, the inline check SVG in `BlockRow`, and the grid `.dot`.
- **`Button.svelte`** — `variant: 'primary' | 'secondary' | 'quiet'`, renders `<button>` or `<a>` (`href`). Primary 56 px tall with accent fill; disabled primary is glass fill + muted text (not a dimmed accent); quiet is muted text with a 44 × 44 minimum target. Press feedback lives here. Replaces `.primary`/`.secondary`/`.quiet`/`.strong`/`.action`/`.start a` copies in `LogSet`, `DaySheet`, `DayActions`, `SessionView`, `BlockRow`, `IntervalTimer`, `SyncSettings`, `Plan`.
- **`Row.svelte`** — leading, marks slot, trailing value, optional `href` (chevron on phone), min 52 px, border between rows, pressed state. Adopt in Week rows, ProgressRows, the desktop Progress list, the DaySheet reason list, WeekSummary rows if it fits.
- **`Disclosure.svelte`** — native `<details>/<summary>` with a rotating chevron, optional `name` group, reveal animation as today. Adopt for block rows, Why, More, NotLogged, Rules sections, DaySheet note. Must keep working before hydration (existing e2e covers it).
- **`Segmented.svelte`** — generic choices with `aria-pressed`, selected = accent fill, optional planned value shown as an accent dot, `columns` prop so ten choices wrap as 2 × 5 at ≥44 px each. Replaces `RangePicker`, `EffortButtons` (both sizes), DaySheet `.choices`.
- **`ScreenHeader.svelte`** — kicker, title (h1 or h2 via `nested`), meta slot, optional back target and trailing slot. Adopt on Today, Week, Day, Progress, detail pages, Rules, Sync, the desktop panes.
- **`Sheet.svelte`** — the dialog shell from `DaySheet` (bottom sheet on phone, centred on desktop, title, close button, focus handling, scrim token). `DaySheet` becomes its content.
- One shared `visually-hidden` utility (global class in `tokens.css` or a component), replacing the three copies.

## Acceptance criteria
1. Each component above exists in `src/lib/ui/` and every listed copy is gone: `grep -rn "\.primary {\|\.visually-hidden {\|summary::-webkit-details-marker" src/lib/features src/routes` returns only uses of the shared pieces (or nothing).
2. `HardDot.svelte` and `ConflictMarker.svelte` are deleted; all marks render through `Mark`.
3. The compact effort scale renders as two rows of five with each button ≥44 × 44 at 390 px.
4. A disabled primary (Save with no RPE) shows glass fill and muted text, not dimmed accent.
5. Before/after screenshots at 390 and 1440 of Today (block open), Week, a set step, the session step, the time-off sheet, Progress (phone list and desktop), Rules: no unintended visual change beyond 3–4.
6. Existing behaviour holds: CI e2e green (tests that asserted old class names or markup may be rewritten under the trailer).

## Files
New: `src/lib/ui/{Mark,Button,Row,Disclosure,Segmented,ScreenHeader,Sheet}.svelte`. Edited: every feature component listed. Deleted: `HardDot.svelte`, `ConflictMarker.svelte`, `RangePicker.svelte`, `EffortButtons.svelte` (or kept as thin wrappers, implementer's call).

## Risks
- Largest chunk. If it runs long, split: (a) Mark + Button + Segmented, (b) Row + Disclosure + ScreenHeader + Sheet. Hand back with the split rather than shipping half-adopted components.
- Layer lint (`lint/layers.ts`): `ui` must not import features; keep components generic.
