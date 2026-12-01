# Month 2 rules, from each author (apply every week)

## bare
Month 1 rules stand (loads, ROW rule, one barbell, Thu rule, cut order). Changes:
- **Tue order:** W5, W6, W8: press (wendler), G skill (glassman), superset. W7: press TM test, skill, easy run (first) last; superset only if the run is dropped.
- **Sets stay at 3 in W5-6.** agree-lifting.md allows 4 if easy runs stayed easy, but press with FSL 5x5 (20) + skill (8) + 12 min already fills the 40. No fourth set.
- **Thu order:** easy run (first 10 min is the warmup), skill, then mine.
- **Menu change, W8 (once):** Tue DB floor press becomes a close-hand push-up in the vest, feet on the 20 in box; the row stays barbell. Both 6-8 reps, RPE 8 (reps and weight as levers, §4.3). Hands just inside the shoulders, elbows close, chest to the floor. Push-ups all sets, then row all sets, rest 60-90 s. Thu side plank becomes dead bug.
- `VPU_W8` = vest lb used in W8 at RPE 7, 0 if none. From W9: `VPU_Wn = IF(every set reached 8 at RPE 8 or less, IF(VPU_W(n-1)=0,20,MIN(40,VPU_W(n-1)+5)), VPU_W(n-1))`, to the nearest vest setting. At 40, add a 3 s lowering, then a 1 s pause at the bottom. Feet on the floor instead of the box: log it and keep it. `ROWH_W8` = row load at 6-8 reps and RPE 7; same rule. One-arm rows and return sessions do not count. **W8 Tue missed:** the first of W9 or W10 done sets them: 2 sets each at RPE 7, 6-8 reps, and those loads stand as that week's `VPU_Wn` and `ROWH_Wn`. Push-up and row separately; if one has no load logged by W11, skip it on W11 Tue.

## first
Month 1 rules stand (easy ceiling `{{1.18*P10k}}` with the talk test, `longest_30d` cap, dropped not doubled, Thursday's first 10 min is the warmup, log, pain stops). Profile sections as §.

**W4 checkpoint, from W5.** If every easy run was RPE 4 or less, nothing hurt and no long run was missed for pain or illness (skiing, travel or a holiday is not a failure), run the weeks as written. If one condition failed, until the W8 checkpoint: hold the long run at `{{MIN(6, 1.10*longest_30d)}}` mi, drop the W7 Tue run, everything else as written [INFERENCE]. The W4 mile changes no run here: `P10k` moves at 10k tests only. FF_s above 0.22: easy miles and the W7 tempo are protected (hinshaw).

## glassman
Theme: same movements, more of them. Barbell cycling moves from 0.5 to 0.6 of CJ; pulling volume rises; benchmarks Diane and Row 5k. If W1 CJ was not logged, every CJ-based load is one you can cycle for 10 unbroken cleans. Scale order: load, volume, movement. Planned whole-day session RPE is on each metcon. If W1-4 easy runs were above RPE 4, the section 10 trigger fired in W3-4, or the W4 checkpoint failed, drop one round from each mid metcon (W6 Mon: one round of part C).

## hinshaw
Month 1 scaling rule stands: cut reps, not pace. More than 1 s fast, slow down; more than 3% slow on two reps, stop. Pain or tightness: stop. Missed: dropped. Tmile is the W4 measured mile.

## wendler
Loads are formulas from shape §8. W5-W7 use TM_c2, W8 uses TM_c3. If MROUND gives a load you lack plates for, round down. Log sets, reps and whether each was clean. Month 1's accepted cost (Thu easy run before Fri deadlift) and its rule stand (Thu above RPE 4: Fri deadlift FSL 5x5 becomes 3x5, and 3x5 is dropped); W8 Thu is 3.5 mi. Enter the hold flags (`hold2_x`) by hand the same day. A blank counts as clean, so an unlogged miss raises the TM.
