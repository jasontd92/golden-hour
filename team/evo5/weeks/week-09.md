# Week 9 (Mon 2027-01-25 to Sat 2027-01-30)

## Every session
After every session write three things: how hard the whole session felt (session RPE, 0–10) times its minutes, the label it was meant to have (EASY or HARD), and on easy runs whether you could speak in full sentences. Easy means RPE 4 or less; the ceiling is {{1.18*P10k}} s/mi, and the talk test overrides it. There is no such thing as too slow on an easy day. If an easy run went above 4, run the next one slower. If your effort reps faded more than 5%, or a hard day felt 2 RPE above plan, on two hard days in a row, the next Friday metcon (or Monday's, if that Friday has none) becomes easy practice, then carry on. A benchmark that day is skipped, not moved. W11–13 retests are the exception: they go ahead unless there is pain or rules-return.md drops them. A missed session is dropped, never doubled. The thresholds are coaching judgment, not tested numbers.
Signed: seiler

## Mon 01-25 (HARD)
### Lift: Squat [wendler]
**Purpose:** Squat PR set at a weight the training max has earned. Grace follows, so Grace is not fresh.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main:** 3 @ {{MROUND(0.70*TM_squat_c3,5)}}, 3 @ {{MROUND(0.80*TM_squat_c3,5)}}, then **PR set @ {{MROUND(0.90*TM_squat_c3,5)}}: at least 3, target {{MIN(8,MAX(3,ROUNDUP(ROUND(30*(RM_squat/MROUND(0.90*TM_squat_c3,5)-1),1),0)))}} reps**. Rest 2 min, 3 before the PR set. Reaching the target ends the set; stop earlier with one rep left in the tank. Log load and reps; e1RM = w*r*0.0333 + w.

**FSL:** 3x5 @ {{MROUND(0.70*TM_squat_c3,5)}}. Rest 60-90 s.

**Minutes:** 16-18 of 40. Grace follows (glassman).

**Scaling:** Every rep clean, bar speed steady. Stop a set when a rep slows badly or form breaks; never miss. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Grace (repeat; after squat PR set and FSL, not fresh) [glassman]
Planned session RPE 9 (test).
30 clean and jerks at 135 for time. Purpose: progress on the block's loudest loss (6:17 = 377 s after a 400, November). Target: below {{GRACE}} s (November), pace 3 reps / 30 s from the start (about 5:00). Fast singles are fine. Log as GRACE_W9; GRACE stays November's. Scale: if the first 5 reps at 135 are not sound, finish at 115 and log it as scaled. At the 10 min cap, stop and log reps.

Signed: wendler, glassman

## Tue 01-26 (easy)
### Lift: Press [wendler]
**Purpose:** Press PR set. It follows Monday's Grace (30 jerks), so read a short set as fatigue, not lost strength.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main:** 3 @ {{MROUND(0.70*TM_press_c3,5)}}, 3 @ {{MROUND(0.80*TM_press_c3,5)}}, then **PR set @ {{MROUND(0.90*TM_press_c3,5)}}: at least 3, target {{MIN(8,MAX(3,ROUNDUP(ROUND(30*(RM_press/MROUND(0.90*TM_press_c3,5)-1),1),0)))}} reps**. Rest 2 min, 3 before the PR set. Reaching the target ends the set; stop earlier with one rep left in the tank. Log load and reps; e1RM = w*r*0.0333 + w.

**FSL:** 3x5 @ {{MROUND(0.70*TM_press_c3,5)}}. Rest 60-90 s.

**Minutes:** 16-18 of 40. Then skill (glassman, 8), then bare's superset.

**Scaling:** Every rep clean, bar speed steady. Stop a set when a rep slows badly or form breaks; never miss. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Skill (pull-up ladder, 8 min) [glassman]
Purpose: bigger sets for the retest ahead.
5 x {{FLOOR(0.6*PU,1)}} strict, rest 75 s. Stop a set before form changes. RPE 6 or less; stop when a rep slows.
Scaling: one rep fewer per set, then one set fewer, then ring rows at the same reps.

### Accessory [bare]
**Purpose:** heaviest accessory work of the block, behind the press PR set (§4.6).
**Prescription:** close-hand push-up, feet on the box, vest `{{VPU_W9}}` lb, 3 x 6-8, RPE 8; then barbell row 3 x 6-8 @ `{{ROWH_W9}}`, RPE 8. Rest 60-90 s.
**Log:** bodyweight, record only (athlete's own target, no advice).
**Minutes:** 12-14. Press 16-18 + skill 8 + 14 = 38-40.
**Scaling:** Grace was Monday: back tired, one-arm DB row, free hand on the box; shoulders tired, push-ups 2 sets. Press ran past 18: 2 sets each.

Signed: wendler, glassman, bare

## Wed 01-27 (HARD)
### Run (4 x 8 min) [seiler]
Plan RPE 8, whole session.
**Purpose:** the block's main accumulation session: 32 minutes of hard work at one repeatable effort. It is also the baseline for W11, so run it as you mean to repeat it.

**About 53 min, about 5.4 mi (signed table 5.5).** Road, track or treadmill (1% or flat). Write down where; W11 uses the same place.
1. Warmup, 10 min: 8 min easy at talk test, then 3 x 15 s relaxed pick-ups, walking between.
2. **4 x 8 min, 2 min walk between (38 min).** Maximal sustainable effort, RPE 8: the hardest pace you could hold for all four. Pace check {{0.94*P10k}}–{{0.98*P10k}} s/mi, about {{ROUND(480/(0.96*P10k),2)}} mi per rep [INFERENCE: multipliers]. Expect the slow half of that band; these reps are longer than W5's.
3. Cooldown, 5 min walk.

**Effort governs.** Rep 1 sets the pace for all four. If the check pace needs more than RPE 8, run slower. Don't chase rep 4. Pace numbers change only at tests.
**5% fade rule:** log each rep's pace. If a rep is more than 5% slower than rep 1 (slower than {{1.05*rep1_pace}}), stop the reps, walk the cooldown and log "fade". It counts toward the section 10 trigger. Ending early [INFERENCE].
**Scaling:** heavy legs from Monday's squats and Grace: 3 x 8 min, same effort, about 43 min and 4.3 mi. Calf or hamstring tight: 2 x 8 min, or drop it. Pain: stop. Missed: dropped, not doubled.
**The step up:** 16.25 mi against 12 in the W8 cutback and 15 in W7. If the W8 checkpoint failed, 3 x 8 min and the m3-first checkpoint miles.

**Log:** pace per rep, place, surface, temperature, session RPE, minutes, label HARD.
**Why (profile):** 4 x 8 at 2 min recovery is the design with the largest gains in Seiler et al. 2013 (§5): one 7-week trial of cyclists, twice weekly. Here it appears twice in a block, so I claim the direction, not its size. Pace repeatable from rep 1 (§5, SECONDARY).

Signed: seiler

## Thu 01-28 (easy)
### Run [first]
**Purpose:** easy miles the day after 4 x 8 min, the longest Wed of the block.
**Prescription:** 2 mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 20-22.
**Scaling:** legs heavy: slower, walk breaks; bike at the same minutes if sore.
**Note:** Friday's metcon carries 0.75 mi (5 x 0.15). Week total 5.5 + 2 + 0.75 + 8 = 16.25, about a third over W8's cutback.

### Skill (practice, 8 min) [glassman]
Purpose: largest sets of the block.
Ring dips 3 x {{MAX(2,FLOOR(0.65*DIP,1))}}; HSPU 3 x {{MAX(1,FLOOR(0.65*HSPU,1))}}; L-sit 3 x {{MAX(5,FLOOR(0.7*LSIT,1))}} s. RPE 6 or less; stop when a rep slows.
Scaling: if a baseline is blank or 0, use feet-assisted ring dips x 5 for dips, pike push-ups x 5 for HSPU, tuck holds x 10 s for L-sit; same number of sets. Otherwise one rep fewer, then one set fewer. Pain: skip.

### Accessory [bare]
**Purpose:** trunk only, as W1.
**Prescription:** dead bug 2 x 8/side.
**Minutes:** 4.
**Scaling:** skip if the L-sit work left the trunk tired.

Signed: first, glassman, bare

## Fri 01-29 (HARD)
### Lift: Deadlift [wendler]
**Purpose:** Deadlift threes at minimum reps, no FSL: a running metcon follows and Sat is 8 mi.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (minimum reps, no PR set):** 3 @ {{MROUND(0.70*TM_dl_c3,5)}}, 3 @ {{MROUND(0.80*TM_dl_c3,5)}}, 3 @ {{MROUND(0.90*TM_dl_c3,5)}}. Rest 2 min.

**Minutes:** 10-11 of 40. Gear metcon follows (glassman, hinshaw).

**Scaling:** Every rep clean, bar speed steady. Stop a set when a rep slows badly or form breaks; never miss. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Metcon (mid; with pacing run; after deadlift minimum reps, no FSL) [glassman]
Planned session RPE 7. Run pace: hinshaw.
Purpose: as W3 Fri, 5 reps of 0.15 mi at P10k; compare splits with W3.
5 rounds for time: 0.15 mi run in {{0.15*P10k}} s (treadmill {{3600/P10k}} mph), {{FLOOR(0.35*PU,1)}} strict pull-ups, 8 DB push press (35s).
Minutes 10–14. Runs on pace; lose time elsewhere. Scale: DB 25s, 4 rounds, ring rows. Heavy legs or back: bike 0.3 mi instead of each run. Score time and run splits.
Run condition (agree-running.md): the runs stand only if every run so far in the block's last two weeks was completed pain-free; otherwise bike 0.3 mi for each.

### Run (gear note for the metcon, 5 x 0.15 mi) [hinshaw]
**Purpose:** the W3 task with more reps at the same pace. Pacing practice, not a threshold dose.
**Gear:** P10k. Each 0.15 mi in {{0.15*P10k}} s, treadmill {{3600/P10k}} mph. Set the belt before the round, step on at speed, time from step-on.
**Warmup:** inside the session's 10 min, on the bike. After deadlifts, one 10 s step-on at the set speed.
**Pace rule:** no faster than the target. More than 1 s fast: slow the next. More than 3% slow on two runs: bike 0.3 mi for the rest.
**Minutes:** inside Glassman's 10-14. **Planned RPE:** runs 6-7; the session is his 7.
**Log and compare:** every split. Set splits 1-3 and the drift beside W3's. The rounds differ (fewer pull-ups and presses here, two more rounds), so equal splits do not mean equal fatigue. If 1 is already slow, the 4x8 on Wed was not recovered.
**Run condition (agree-running.md):** run only if every run in the last two weeks was completed pain-free; otherwise bike 0.3 mi for each.
**Scaling:** heavy legs: 3 runs, then bike 0.3 mi for the rest. Pain: stop.

Signed: wendler, glassman, hinshaw

## Sat 01-30 (easy)
### Run [first]
**Purpose:** longest run so far, after a metcon day.
**Prescription:** `{{MIN(8, 1.10*longest_30d)}}` mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 81-88. Water and something to eat if you want it.
**Scaling:** legs or back heavy from Friday: stop at 6 mi or use the bike.

Signed: first
