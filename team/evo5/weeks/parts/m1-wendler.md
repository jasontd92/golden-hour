# Month 1 lifting, W1-W4 (wendler)

Loads are formulas from shape §8. W1-W3 use TM_c1. W4 uses TM_c2, which equals TM_c1 for any lift whose W3 session was skipped, or in which any Leader 1 rep was missed or ugly. If MROUND gives a load you lack plates for, round down. Log sets, reps and whether each was clean. Accepted cost: my source says "Never do conditioning the day before lower body lifting" (§4.6), and easy runs sit every Thu before Fri deadlift. I accept them as easy only (talk test, RPE 4 or less) and read the rule as barring hard work [INFERENCE]. If Thu's run goes above RPE 4: Fri deadlift FSL 5x5 becomes 3x5, and 3x5 is dropped. Enter the hold flags (`hold1_x` for W1-W3, `hold2_x` from W4) by hand the same day. The squat session missed on W1 Mon does not set `hold1_squat`; W3 Mon's and the reps done are what count. A blank counts as clean, so an unlogged miss raises the TM.

### W1 Mon | Lift: none
Missed 11-30 (unwell): dropped, not made up. The squat starts W2 Mon; the clean and jerk single is W1 Fri.

Signed: wendler


### W1 Tue | Lift: Press
**Purpose:** First session of the block: press practice at a light load, FSL 3 sets.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.65*TM_press_c1,5)}}, 5 @ {{MROUND(0.75*TM_press_c1,5)}}, 5 @ {{MROUND(0.85*TM_press_c1,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.65*TM_press_c1,5)}}. Rest 60-90 s.

**Minutes:** 14-15 of 40. Then skill (glassman, 8), then bare's superset.

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last. Not back to normal: main sets only, no FSL. Still unwell: rest, the whole session; dropped, not made up.

Signed: wendler, bare (order and minutes)


### W1 Fri | Lift: Deadlift
**Purpose:** Learn the metcon load on a light single, then the first deadlifts of the block. Sat is the long run, so finish fresh.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Clean and jerk, before the main sets, replaces deadlift FSL (12 min):** build by feel from the empty bar in small jumps (3, 2, 2, then singles, rest 60-90 s) to one sound single at about RPE 8. Stop at the first slow rep or any miss. Log it as `CJ`. It sets metcon loads; it is not a max. No previous clean and jerk max is used as a target. Then deadlift main sets. Fast lift before slow, on a light deadlift day [INFERENCE]. If not back to normal, or Thu's run went above RPE 4, skip the single, leave `CJ` blank and do the main sets; the metcons' no-CJ rule covers it.

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.65*TM_dl_c1,5)}}, 5 @ {{MROUND(0.75*TM_dl_c1,5)}}, 5 @ {{MROUND(0.85*TM_dl_c1,5)}}. Rest 2 min.

**Minutes:** C&J 12, deadlift main 8-9; about 21 of 40. Metcon follows, 6-9 (glassman).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last. Still unwell: rest, the whole session; dropped, not made up.

Signed: wendler


### W2 Mon | Lift: Squat
**Purpose:** First squat of the block, so it uses the W1 percentages (65/75/85), not 70/80/90: start too light. FSL 3 sets so Fran gets its share. The Fran score follows squats: mark it not fresh.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.65*TM_squat_c1,5)}}, 5 @ {{MROUND(0.75*TM_squat_c1,5)}}, 5 @ {{MROUND(0.85*TM_squat_c1,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.65*TM_squat_c1,5)}}. Rest 60-90 s.

**Minutes:** 16-17 of 40. Fran follows (glassman).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

Signed: wendler


### W2 Tue | Lift: Press
**Purpose:** Second wave of the press, with the HSPU baseline taken between main and FSL.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.70*TM_press_c1,5)}}, 5 @ {{MROUND(0.80*TM_press_c1,5)}}, 5 @ {{MROUND(0.90*TM_press_c1,5)}}. Rest 2 min.

**Order:** main sets, rest 3 min, **glassman's W2 Tue skill piece (HSPU baseline, log `HSPU`)**, then FSL.

**FSL:** 3x5 @ {{MROUND(0.70*TM_press_c1,5)}}. Rest 60-90 s.

**Minutes:** Press main 8, glassman's skill piece (HSPU baseline, pull-ups) 8 after 3 min rest, press FSL 6; about 25 of 40. Bare's superset (up to 12) only if time remains.

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

Signed: wendler, bare (order and minutes)


### W2 Fri | Lift: Deadlift
**Purpose:** First full FSL dose on the hinge: the complementary volume earlier evolutions lacked.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.70*TM_dl_c1,5)}}, 5 @ {{MROUND(0.80*TM_dl_c1,5)}}, 5 @ {{MROUND(0.90*TM_dl_c1,5)}}. Rest 2 min.

**FSL:** 5x5 @ {{MROUND(0.70*TM_dl_c1,5)}}. Rest 60-90 s.

**Minutes:** 20-22 of 40. Metcon follows, up to 18 (glassman).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

Signed: wendler


### W3 Mon | Lift: Squat
**Purpose:** Heaviest Leader 1 squats at five clean reps; FSL is 3 sets to make room for the long metcon.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.75*TM_squat_c1,5)}}, 5 @ {{MROUND(0.85*TM_squat_c1,5)}}, 5 @ {{MROUND(0.95*TM_squat_c1,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.75*TM_squat_c1,5)}}. Rest 60-90 s.

**Minutes:** 16-17 of 40. Long metcon, about 20 (glassman).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

Signed: wendler


### W3 Tue | Lift: Press
**Purpose:** Heaviest Leader 1 press, plus the full FSL dose.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.75*TM_press_c1,5)}}, 5 @ {{MROUND(0.85*TM_press_c1,5)}}, 5 @ {{MROUND(0.95*TM_press_c1,5)}}. Rest 2 min.

**FSL:** 5x5 @ {{MROUND(0.75*TM_press_c1,5)}}. Rest 60-90 s.

**Minutes:** up to 20 of 40. Then skill (glassman, 8), then bare's superset 12; bare drops to 2 rounds if this runs over.

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

Signed: wendler, bare (order and minutes)


### W3 Fri | Lift: Deadlift
**Purpose:** Heaviest Leader 1 deadlift. FSL is 3 sets, not the 5 of agree-lifting, because a running metcon follows and Sat is the long run.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.75*TM_dl_c1,5)}}, 5 @ {{MROUND(0.85*TM_dl_c1,5)}}, 5 @ {{MROUND(0.95*TM_dl_c1,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.75*TM_dl_c1,5)}}. Rest 60-90 s.

**Minutes:** 16-17 of 40. Pacing-run metcon follows, 8-11 (glassman, hinshaw).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last. If skipped: no make-up; TM_dl_c2 = TM_dl_c1.

Signed: wendler


### W4 Mon | Lift: Squat
**Purpose:** First week of Leader 2 on the new TM, back at 65/75/85; FSL drops to 3 to line up with the running cutback. The mile is Wed.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.65*TM_squat_c2,5)}}, 5 @ {{MROUND(0.75*TM_squat_c2,5)}}, 5 @ {{MROUND(0.85*TM_squat_c2,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.65*TM_squat_c2,5)}}. Rest 60-90 s.

**Minutes:** 16-17 of 40. Short metcon follows (glassman).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

Signed: wendler


### W4 Tue | Lift: Press
**Purpose:** Light press week on the new TM, FSL 3 sets.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.65*TM_press_c2,5)}}, 5 @ {{MROUND(0.75*TM_press_c2,5)}}, 5 @ {{MROUND(0.85*TM_press_c2,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.65*TM_press_c2,5)}}. Rest 60-90 s.

**Minutes:** 14-15 of 40. Then skill (glassman, 8), then bare's superset.

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

Signed: wendler, bare (order and minutes)


### W4 Fri | Lift: Deadlift
**Purpose:** Christmas Day, light deadlift on the new TM, two days after the mile.

**Warmup:** 8 min: general warmup, then 3x5 warm-up sets. No box jumps: the holiday session is 30 minutes.

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.65*TM_dl_c2,5)}}, 5 @ {{MROUND(0.75*TM_dl_c2,5)}}, 5 @ {{MROUND(0.85*TM_dl_c2,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.65*TM_dl_c2,5)}}. Rest 60-90 s.

**Minutes:** About 17 of lifting; about 30 all in (warmup trimmed to 8, cooldown 5). Lift only: no metcon, no accessories.

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last. If skipped: no make-up; W4 is not a gate for the next cycle.

Signed: wendler

