# Week 12 (Mon 2027-02-15 to Sat 2027-02-20)

## Every session
After every session write three things: how hard the whole session felt (session RPE, 0–10) times its minutes, the label it was meant to have (EASY or HARD), and on easy runs whether you could speak in full sentences. Easy means RPE 4 or less; the ceiling is {{1.18*P10k}} s/mi, and the talk test overrides it. There is no such thing as too slow on an easy day. If an easy run went above 4, run the next one slower. If your effort reps faded more than 5%, or a hard day felt 2 RPE above plan, on two hard days in a row, the next Friday metcon (or Monday's, if that Friday has none) becomes easy practice, then carry on. A benchmark that day is skipped, not moved. W11–13 retests are the exception: they go ahead unless there is pain or rules-return.md drops them. A missed session is dropped, never doubled. The thresholds are coaching judgment, not tested numbers.
Signed: seiler

## Mon 02-15 (HARD (test))
### CrossFit Total [wendler]
**Purpose:** Test what the block built. Compare with 750 (255/160/335) in November; no target load. Nothing hard Sat or Sun before it.

**Variables:** `best_x` = the larger of the W9 and W10 PR-set e1RMs for that lift (deadlift: W10 only); blank if none was logged. `fail_x` = 1 if reps7_x was logged and is under 3, else 0: {{IF(ISBLANK(reps7_x),0,IF(reps7_x<3,1,0))}}. `E_x` = {{IF(fail_x=1,IF(ISBLANK(best_x),TM_x_c3/0.85,best_x),IF(ISBLANK(best_x),RM_x,MAX(best_x,RM_x)))}}. November's max is the floor because the press PR sets followed Grace and MI #3; a lift that failed the W7 test uses its PR set, or its lowered TM.

**Order:** squat, press, deadlift, all on Mon, three attempts each, best good lift counts. Then pull-ups (glassman).

**Ramp for each lift:** 5 @ {{MROUND(0.40*E_x,5)}}, 3 @ {{MROUND(0.60*E_x,5)}}, 1 @ {{MROUND(0.75*E_x,5)}}, 1 @ {{MROUND(0.83*E_x,5)}}. Press and deadlift can skip the first set. Rest about 1 min.

**Attempts (rest 2-3 min):**
1. {{MROUND(0.90*E_x,5)}}, must be easy.
2. {{MROUND(0.97*E_x,5)}}, a lift you expect to make.
3. By feel, and only as high as `cap_x` = {{MAX(FLOOR(k_x*A2_x,5),IF(E_x>=RM_x,RM_x+5,0))}}, where A2_x is attempt 2 and k_x is 1.075 on squat, 1.05 on press and deadlift. Full jump only if attempt 2 was fast, about half if it was slow, none if it was a grind. The RM_x+5 term lets a PR be attempted when the percentage alone stops short. Loads move in 5 lb steps: the athlete has 2.5 lb plates (2026-11-30), used as a pair. (Test jumps are "a little bigger than 5%", §6; 7.5% on squat, where November left "juice", is [INFERENCE], from bare.)

**Minutes:** general warmup 8; squat 14; press 10; deadlift 12; rest 10 and pull-ups 2 (glassman); cooldown 3; about 59, with no transition on a test day. If it runs long, shorten the rest before pull-ups.

**Scaling:** A missed attempt may be repeated once at the same weight; never go up after a miss. Form breaks: that lift ends. Use safeties on squat, and no spotter-assisted reps. Back pain: skip the deadlift and record the rest.

**Log:** each lift's best good weight and the total; `RM_x` for the next block is the new best.

### Pull-ups (after CFT) [glassman]
Max unbroken strict pull-ups, one set, November's order. Purpose: retest, beside {{PU}}. Log as PU_re. Rest 10 min after the total. Scaling: none; elbow or shoulder pain, skip it.

Signed: wendler, glassman

## Tue 02-16 (easy or rest)
### Lift: none [wendler]
Rest or easy (shape §7). No lifting for the rest of W12 or in W13.

Signed: wendler

## Wed 02-17 (easy (sharpening))
### Run (4 x 200, Feb 17) [hinshaw]
**Purpose:** keep the legs quick between the CFT and Saturday's 10k. Sharpening, not training.
**Where:** track or measured flat ground. Planned session RPE 4, label EASY (sharpening). If it is above 4, you were too fast.
- **Warmup, 11 min:** 800 m easy jog, 3 min drills, 2 x (100 m stride, 100 m walk).
- **Main, about 12 min:** 4 x 200 m in {{200*Tmile/1609.34}} s each, 200 m walk and about 2 min between.
- **Cooldown, 4 min:** 600 m easy jog.

Total 2.0 mi (800 + 400 + 800 + 600 + 600 m), about 27 min.
**Scaling:** legs heavy from Monday's CFT: 2 x 200. Any tightness: 2 mi easy. Never add reps.

Signed: hinshaw

## Thu 02-18 (easy or rest)
### Run [first]
**Purpose:** easy, two days before the 10k.
**Prescription:** 1.5 mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 15-17.
**Scaling:** legs heavy from the CFT: walk 20 min instead. Friday 2/19 is off or a 20 min walk: no run, no hard work.

Signed: first

## Fri 02-19 (easy or rest)
### Run [first]
**Purpose:** rest before the 10k.
**Prescription:** off, or an easy 20 min walk. No run, no hard work. **Minutes:** 0-20. **Scaling:** off if anything is sore.

Signed: first

## Sat 02-20 (HARD (test))
### Run (10k retest, 2027-02-20) [first]
**Purpose:** measure the block. November's 53:03 was run tired after the CFT and the bike, so part of any gain is freshness; report both facts beside the result.
**Where:** the November course if you know it, otherwise a flat measured 6.2137 mi or a certified route. Not a treadmill. Record course, surface, climb, temperature and shoes.
Planned session RPE 9 (test).
- **Warmup, 14 min:** 1 mi easy, then 4 x 20 s at about 10k pace, walk back; start within 5 min.
- **Main: 10 km for time.** Mile 1 at `{{P10k}}`, no faster; it will feel easy. Miles 2-4 by effort at RPE 8, as fast as keeps you even. From mile 5 race what is left. Record each mile split.
- **Cooldown:** walk 10 min, then easy stretching if wanted.
**Minutes:** about 80.
**Scaling:** none; it is a test. Pain, illness or unsafe ground: do not run it. It is dropped, not moved into W13 (the mile and 400 are there), and T10k stays 3183.
**Report:** log as `T10k_re`; `{{T10k_re/6.2137}}` is the next block's P10k; `T10k` and `P10k` keep November's value through W13. Change from 3183 s, mile splits, RPE. Best-era marks: 47:34 (Oct 2023), 47:47 (Aug 2023). Pacing is [INFERENCE]: no 10k plan in my sources (§8).
**After:** no full-effort running until the Thu mile (shape §7; Galloway, SECONDARY). The new P10k is for the next block.

Signed: first
