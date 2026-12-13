# WS9 — Run-logging fields

Audit item 9. DESIGN.md §1.10 (the plan's words and the app's fields agree).

## Scope
Plan text asks the athlete to log miles, minutes, average pace and session RPE for runs; the app only takes RPE. Add the fields; do not change coach text (CEO decision).
- On the session step of a session whose plan asks for run data (a `run`/conditioning block whose text asks to log distance or time; detect from structured plan data if it exists, otherwise from the prescription kind), show **distance** (mi, one decimal) and **duration** (mm:ss or h:mm:ss) fields before the whole-day RPE. Pace is **computed** and shown, not typed.
- Store them on the session record as optional fields, e.g. `run: { distanceMi, seconds }`. The change is **additive**: older records without them stay valid on every device; the sync wire format accepts both; the server schema/migration (drizzle) is additive. Update `schemas/` via `pnpm schema:emit` if session-log is emitted there.
- Saved session summary shows distance · time · pace.
- Progress: if a benchmark is a run distance (e.g. 10k), a logged run of that distance is **not** auto-counted as a benchmark result in this chunk (out of scope; note it as follow-up).

## Acceptance criteria
1. The long-run session step at 390 shows distance and duration fields and a computed pace after both are entered; screenshot.
2. Saving stores them; reload shows them in the saved summary (e2e).
3. A session record without run fields (existing data) still loads and syncs (unit test on the parser/schema).
4. Sync round-trips the new fields (existing sync test pattern, extended).
5. Sessions with no run blocks show no run fields.
6. `pnpm check` green, including plan text unchanged and schema drift checks; CI green.

## HALT
Any change that would rewrite or drop existing records, or change the sync wire format incompatibly: stop and hand back to the PM.

## Files
`src/lib/features/log/{LogSet.svelte,flow.svelte.ts,session-step.ts,entry.ts}`, `src/lib/domain/log.ts`, `src/lib/server/db/*` + `drizzle/` migration, `src/routes/api/sync/*`, `schemas/*`, tests.
