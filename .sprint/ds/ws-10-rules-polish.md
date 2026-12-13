# WS10 — Rules, Sync and polish

Audit items 34, 35, 37 (36 dropped after correction). DESIGN.md §1.5, §7, §9.

## Scope
- **Rules (item 35).** Lead with the decision. When opened for a reason (`?for=sick`), the first thing is "When can I train hard again?" answered as a short checklist of conditions for that reason, drawn from the existing rule text (coach-written; **do not change the words**, only how sections are chosen, ordered and laid out). The prose sections follow as disclosures. The generic page title becomes a plain name ("Coming back"). Rules links appear from Plan (WS3 adds nav; this chunk adds a visible entry on the Plan screen if WS3 did not).
- **Sync page.** Uses `ScreenHeader`; shows the state per §4 Sync (synced / pending / failed with what to do), the pending count, and the token form with the shared Button.
- **Press feedback (item 34).** Confirm press styles exist only in shared components and the global rule; remove any remaining copies.
- **768–1023 px (item 37).** No change; confirm the centred column renders cleanly at 820 × 1180 and note it in the PR.
- **Sweep.** Run DESIGN.md §10 across every screen at the three sizes and fix Low/Medium findings that belong to no other chunk. List what you fixed and what you left.

## Carried in from verifiers
- WS2 [Low]: Rules disclosure chevrons sit right after the label; block/Today disclosures put them at the right edge. One position everywhere (right edge).
- WS2 [Low]: `Row` press is `scale(0.98)`; §8 says 0.97.

## Acceptance criteria
1. `/rules?for=sick` at 390 opens with the checklist for sick first; screenshot. Rule words are byte-identical to the source (plan-check / coach check green).
2. Sync page shows its state and uses shared components; screenshot with a pending entry.
3. `grep -rn "scale(0.97)" src` finds only the global rule and shared components.
4. 820 × 1180 screenshot of Today attached.
5. Sweep list in the PR.
6. CI green.

## Files
`src/lib/features/rules/*`, `src/routes/rules/*`, `src/lib/domain/rules.ts` (selection/order only), `src/lib/features/log/SyncSettings.svelte`, `src/routes/sync/*`, any file for sweep fixes not owned by an open chunk.
- (WS4 verify, Low) Today, off: the plain "Since Sat Dec 12" sits in the row with the quiet buttons "Change" and "Coming back" in the same muted style and reads like a third control (§1.2, §7). Move it into the header meta or give it a distinct non-control treatment.
- (WS4 verify, Low) RecentDays strip: days before the plan starts are labelled "…, Rest" for assistive tech. Label them as outside the plan (refinement #25).
- (WS5b, Low) Today and desktop plan set lines ("3 × 5 at 90") carry no unit (§9); a different formatter from LogSet's nextLabel. Add lb.
- (WS5b verify, Low) Saved-session meta reads "RPE 8· 5:10": missing space before the separator.
- (WS8 verify, Low) Progress rows: the trend sparkline sits just left of the value and shifts with value width; give it a fixed column so sparklines align.
