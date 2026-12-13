# Month 1 | bare: Tuesday accessory, Thursday trunk (W1-W4)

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

### W1 Tue | Accessory
**Purpose:** set ROW_W1 and FP_W1; push and pull volume behind the press and pull-ups (§4.6).
**Prescription:** 3 rounds: A. DB floor press x 8-10; B. barbell row x 8-10. Rest 60-75 s after each pair. Round 1 is moderate, RPE 6; rounds 2-3 go to RPE 8 without passing it.
**Log:** load, reps and RPE of each set. `ROW_W1` and `FP_W1` are the heaviest used at RPE 8 or less for at least 8 reps. Bodyweight this week, record only.
**Minutes:** 12.
**Scaling:** floor press to push-up; barbell row to one-arm DB row, free hand on the box, if the back is tired. Not fully recovered from Monday: 2 rounds, RPE 7; those loads still set the baselines.

### W1 Thu | Accessory
**Purpose:** trunk only; nothing on the legs, by the athlete's decision (2026-11-30). Compound lifts, metcons and running load them.
**Prescription:** side plank 2 x 20-30 s/side, 30 s rest. Stop before the hips drop.
**Minutes:** 4.
**Scaling:** bent-knee side plank; skip if short of time.

### W2 Tue | Accessory
**Purpose:** HSPU baseline has priority; weights move only by the load rule.
**Order today:** press main sets, HSPU baseline, press FSL 3x5, then this only if time remains.
**Prescription:** row at `{{ROW_W2}}`, floor press at `{{FP_W2}}`, 8-10 reps, RPE 8. 12 min left: 3 rounds. 8 min: 2. Under 8: skip and log it.
**Minutes:** 0-12.
**Scaling:** pressing tired after HSPU: rows only.

### W2 Thu | Accessory
**Purpose:** trunk only, as W1.
**Prescription:** side plank 2 x 20-30 s/side.
**Minutes:** 4.
**Scaling:** skip if the L-sit work left the trunk tired.

### W3 Tue | Accessory
**Purpose:** progress one lever, row load or floor press reps.
**Prescription:** 3 rounds: row `{{ROW_W3}}` x 8-10; floor press `{{FP_W3}}` x 8-10; dumbbells, add a 3 s lowering if every set reached 10 last time. RPE 8.
**Minutes:** 12; 2 rounds if press FSL 5x5 runs past 20.
**Scaling:** as W1.

### W3 Thu | Accessory
**Purpose:** trunk only, as W1.
**Prescription:** side plank 2 x 30 s/side.
**Minutes:** 4; 0 if the 2.3 mi run takes over 28.
**Scaling:** skip if the L-sit work left the trunk tired.

### W4 Tue | Accessory
**Purpose:** reduced week; arrive fresh for Wednesday's mile.
**Prescription:** 2 rounds: row `{{ROW_W3}}` x 8; floor press `{{FP_W3}}` x 8. RPE 7 or less; no load increase, no tempo.
**Minutes:** 8.
**Scaling:** one-arm DB row, free hand on the box, if the back is tired; skip if sleep was poor.

### W4 Thu | Accessory
**Purpose:** trunk only, as W1.
**Prescription:** side plank 1 x 30 s/side.
**Minutes:** 2.
**Scaling:** skip freely (12/24).

## Signed
Tue W1-4: bare, wendler; glassman pending. Thu W1-4: bare, first; glassman pending.
