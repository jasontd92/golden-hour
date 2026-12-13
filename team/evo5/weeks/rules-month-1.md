# Month 1 rules, from each author (apply every week)

## bare
Rules for every week. Profile sections as §; agreement: shape/agree-lifting.md.
- **Tue order:** press (wendler), G skill (glassman), then my superset, so rows don't tire the pull-ups. W2 differs, see below. Pieces: press up to 20 min, skill 8, mine 12.
- **Thu order:** easy run (first), skill (glassman), then mine, so dips, HSPU and L-sit come before trunk work. The easy run's first 10 min is the warmup, slower than the rest, talk test from the first step [INFERENCE]: W4 is 2.5 mi, and without this the hour doesn't fit.
- **One barbell:** it goes to the row. The press is a DB floor press (no bench at home), so the superset needs no plate changes. Dumbbell pairs are 80, 45, 35, 25, 20, 15: nothing between 45 and 80, so progress by reps, then a 3 s lowering, then a 1 s pause with the upper arms on the floor (§4.3, levers). Floor press and vest push-up in place of a bench are my substitution [INFERENCE]; the floor shortens the range.
- **Loads:** heaviest clean weight, RPE 8 (§5; no RIR rule in my sources). Nothing recent exists for floor press or row; W1 sets them. Every set means every work set (W1: rounds 2 and 3); one-arm rows and return sessions do not count.
- `ROW_Wn = IF(every set reached 10 at RPE 8 or less, ROW_W(n-1)+5, ROW_W(n-1))`. If a week is skipped, carry the last load forward.
- `FP_W1` = per-hand pair. If 80s give under 8 clean reps and 45s give 10 below RPE 6, do push-ups in the vest instead, same sets and reps; `FP_W1` is then vest lb, 0 if none (say which when you log it). `FP_Wn`: dumbbells, the load stays FP_W1 and reps or tempo progress; push-ups, `IF(every set reached 10 at RPE 8 or less, IF(FP_W(n-1)=0,20,MIN(40,FP_W(n-1)+5)), FP_W(n-1))`, to the nearest vest setting; at 40, tempo as for dumbbells. W4 does not count: W5 follows W3.
- **Baseline missed (W1 Tue):** the first Tue superset actually done, W2 or later, follows the W1 Tue prescription, and its loads become ROW_W1 and FP_W1. In W4 or W7, use RPE 7 instead and 2 rounds; those loads are the baseline too. Press and row are treated separately: the first Tue each is done sets its own baseline. If that Tue is W4, W5 uses the W4 load for it.
- **Every Thu:** trunk only, no leg isolation (athlete, 2026-11-30: legs get compound lifts, metcons and running). If time is short, run miles stand and my piece shortens first (first).
- **Cut order:** Thu trunk first, then Tue sets. Trigger: two consecutive easy runs above RPE 4 (agree-lifting.md). Poor sleep or heavy legs: cut these pieces first, then swap the easy Tue/Thu run for the bike; the long run is shortened to its stated stop, or the bike where that day says so, and dropped only for pain; main sets stay unless painful (shape §10). Pain: stop that exercise and log it.
- No isolation, nothing on Mon or Fri, no make-ups.

## first
Rules for every run here. Profile sections as §.
- **Easy ceiling `{{1.18*P10k}}` s/mi.** Full sentences throughout; the talk test overrides the ceiling, and there is no slow limit. RPE 4 or less. Walk breaks are fine if they keep it easy (Galloway's run-walk-run, §1; no set ratio from my sources).
- **Single-run cap:** `longest_30d` = the longest run in the 30 days before the day. Planned miles are `{{MIN(planned, 1.10*longest_30d)}}` (Frandsen, §Frequency evidence). If a long run was missed or cut, use the result, do not catch up.
- A missed run is dropped, never doubled (§4.6).
- **Thursday:** the first 10 min is the warmup, slower than the rest. The run miles stand; if time is short, Bare's trunk work goes first, then skill.
- **Not felt good?** Poor sleep or heavy legs: cut accessories first, then swap the easy Tue/Thu run for the bike at the same minutes (shape.md §10). The long run is shortened to its stated stop, or takes the bike where that day says so; it is dropped only for pain. A day's own Scaling line comes first. Pain or calf tightness: stop, log it.
- **Log:** miles, minutes, average pace, session RPE, talk test yes or no, label EASY (tempo: HARD).
- **Holidays:** Christmas is Fri 12/25 (W4) and New Year's Fri 1/1 (W5). No run either day. W4 Thu is 12/24 and W5 Thu is 12/31; if either is lost to the holiday it is dropped. Sat 12/26 (W4) and Sat 1/2 (W5) stand.

## glassman
Theme: barbell cycling at light loads, squat-pull, strict pulling, reps unbroken in round one (§4.10, §5). W1–2 at ~70% volume. Scale order: load, volume, movement. If CJ was not logged, every CJ-based load is one you can cycle for 10 unbroken cleans.

## hinshaw
Scaling rule for my runs: cut reps, not pace. More than 1 s fast: slow down. More than 3% slow on two reps: stop and go to the cooldown. Tightness or pain: stop. A missed session is dropped, except the mile (see W4).

## wendler
Loads are formulas from shape §8. W1-W3 use TM_c1. W4 uses TM_c2, which equals TM_c1 for any lift whose W3 session was skipped, or in which any Leader 1 rep was missed or ugly. If MROUND gives a load you lack plates for, round down. Log sets, reps and whether each was clean. Accepted cost: my source says "Never do conditioning the day before lower body lifting" (§4.6), and easy runs sit every Thu before Fri deadlift. I accept them as easy only (talk test, RPE 4 or less) and read the rule as barring hard work [INFERENCE]. If Thu's run goes above RPE 4: Fri deadlift FSL 5x5 becomes 3x5, and 3x5 is dropped. Enter the hold flags (`hold1_x` for W1-W3, `hold2_x` from W4) by hand the same day. The squat session missed on W1 Mon does not set `hold1_squat`; W3 Mon's and the reps done are what count. A blank counts as clean, so an unlogged miss raises the TM.
