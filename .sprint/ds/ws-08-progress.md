# WS8 — Progress

Audit items 30 (corrected), 31, 32, 33. DESIGN.md §1 (1, 4, 11), §9.

## Scope
- **Trend on the phone list (item 30).** Each benchmark/lift row shows a small sparkline or delta (direction marked by shape, not colour alone) so the list answers "are the numbers moving?" without opening a row.
- **Evolution on phone (item 30).** The phone detail screen already has the range chart (30 days / 90 days / 1 year / All). Add the "Evolution" choice the desktop has (plan targets, training max, today line) as the default when the item is part of this evolution.
- **Units and recency (item 31).** Every row's value shows its unit (lb, reps, s, time) and "x ago" for when it was set, on phone and desktop lists and detail headers.
- **History rows (item 32).** Source is shown as provenance (e.g. a small source mark or a clear source name; "Notes" must say what it is). A row with no score ("—") plus a conflict reads clearly: e.g. "No total · run split 18:58 vs 18:56" with the conflict mark.
- **All rows (item 33).** "All 23" becomes a navigation row ("All benchmarks", count as trailing value, chevron) using `Row`.

## Acceptance criteria
1. Phone Progress list at 390: each row shows value + unit + recency + trend; screenshot.
2. Phone benchmark detail defaults to Evolution for an item in this evolution; the range choices still work; screenshot.
3. Desktop Progress: units and recency visible on list rows and the stats header; history rows readable as above; screenshot at 1440 and 1024.
4. The "All" rows navigate and read as links.
5. CI green.

## Files
`src/lib/features/progress/*`, `src/routes/progress/**`, `src/lib/domain/progress*.ts`, `evolution-chart.ts`, `range-chart.ts` as needed, progress e2e.
