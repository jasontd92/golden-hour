# Week 7 (Mon 2027-01-11 to Sat 2027-01-16)

## Every session
After every session write three things: how hard the whole session felt (session RPE, 0–10) times its minutes, the label it was meant to have (EASY or HARD), and on easy runs whether you could speak in full sentences. Easy means RPE 4 or less; the ceiling is {{1.18*P10k}} s/mi, and the talk test overrides it. There is no such thing as too slow on an easy day. If an easy run went above 4, run the next one slower. If your effort reps faded more than 5%, or a hard day felt 2 RPE above plan, on two hard days in a row, the next Friday metcon (or Monday's, if that Friday has none) becomes easy practice, then carry on. A benchmark that day is skipped, not moved. W11–13 retests are the exception: they go ahead unless there is pain or rules-return.md drops them. A missed session is dropped, never doubled. The thresholds are coaching judgment, not tested numbers.
Signed: seiler

## Mon 01-11 (HARD)
### Lift: Squat (TM test) [wendler]
**Purpose:** TM test: check that the training max is honest before the Anchor.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main:** 5 @ {{MROUND(0.70*TM_squat_c2,5)}}, 5 @ {{MROUND(0.80*TM_squat_c2,5)}}, 5 @ {{MROUND(0.90*TM_squat_c2,5)}}, rest 2 min; rest 3 min, then **{{MROUND(1.00*TM_squat_c2,5)}} for reps, stop at 5**. Log the clean reps as `reps7_squat`. No FSL, no Jokers.

**Read it:** 3 or more clean reps is a pass; 5 is the target and the end of the set. Under 3 is a fail. Set `hold2_squat` to 1 if any Leader 2 rep was missed or ugly. Leave `reps7_squat` blank if the session was skipped. TM_squat_c3 = {{IF(ISBLANK(reps7_squat),TM_squat_c2,IF(reps7_squat<3,FLOOR(0.9*TM_squat_c2,5),IF(hold2_squat=1,TM_squat_c2,TM_squat_c2+10)))}}.

**Minutes:** About 14 of 40. Long metcon follows (glassman).

**Scaling:** Stop at the first rep that slows badly or loses form; it does not count. No missed reps, and use safeties on squat and press. If a ramp set (70, 80, 90) is not clean, skip the 100% set and record `reps7_squat` as 0. If the test session is skipped, TM_c3 = TM_c2 for that lift.

### Metcon (long ~20; after TM test, no FSL) [glassman]
Planned session RPE 7, not max.
Purpose: steady time-priority triplet, no pressing or pulling before Tue's press test and ladder.
20 min AMRAP: 0.3 mi bike, 12 ab-mat sit-ups, 8 DB hang power cleans (35s).
Even rounds; first and last within 15 s. Not a max: tempo is Wed. Scale: DB 25s, 16 min, then 8 sit-ups. Score rounds + reps.

Signed: wendler, glassman

## Tue 01-12 (easy)
### Lift: Press (TM test) [wendler]
**Purpose:** TM test on the press. Presses should be fresh: no hard pressing on Mon.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main:** 5 @ {{MROUND(0.70*TM_press_c2,5)}}, 5 @ {{MROUND(0.80*TM_press_c2,5)}}, 5 @ {{MROUND(0.90*TM_press_c2,5)}}, rest 2 min; rest 3 min, then **{{MROUND(1.00*TM_press_c2,5)}} for reps, stop at 5**. Log the clean reps as `reps7_press`. No FSL, no Jokers.

**Read it:** 3 or more clean reps is a pass; 5 is the target and the end of the set. Under 3 is a fail. Set `hold2_press` to 1 if any Leader 2 rep was missed or ugly. Leave `reps7_press` blank if the session was skipped. TM_press_c3 = {{IF(ISBLANK(reps7_press),TM_press_c2,IF(reps7_press<3,FLOOR(0.9*TM_press_c2,5),IF(hold2_press=1,TM_press_c2,TM_press_c2+5)))}}.

**Minutes:** About 14 of 40. Then skill (glassman, 8), easy run (first) last; bare's superset only if the run is dropped.

**Scaling:** Stop at the first rep that slows badly or loses form; it does not count. No missed reps, and use safeties on squat and press. If a ramp set (70, 80, 90) is not clean, skip the 100% set and record `reps7_press` as 0. If the test session is skipped, TM_c3 = TM_c2 for that lift.

### Skill (pull-up ladder, 8 min) [glassman]
Purpose: larger sets, fewer of them, in the TM-test week.
4 x {{FLOOR(0.6*PU,1)}} strict, rest 75 s. Easy run last. RPE 6 or less; stop when a rep slows.
Scaling: one rep fewer per set, then one set fewer, then ring rows at the same reps.

### Accessory [bare]
**Purpose:** half assistance in the TM-test week; the run has first claim on time.
**Prescription:** expect to skip it: with the 1.5 mi run the hour is full (59 min). If first's run is dropped: 2 rounds: floor press `{{FP_W6}}` x 8, barbell row `{{ROW_W6}}` x 8. RPE 7, no load increase. Otherwise skip; no make-up.
**Minutes:** 0-8.
**Scaling:** skip if the press test left the shoulders or elbows tired.

### Run [first]
**Purpose:** a fourth, easy exposure between two hard days; only if every run in W5-W6 was completed pain-free and no easy run exceeded RPE 4.
**Prescription:** 1.5 mi easy, no faster than `{{1.18*P10k}}`, after press and skill.
**Minutes:** about 15-17. Warmup 10, press 14, skill 8, transition 5, run 17, cooldown 5 = 59, so Bare's superset is skipped.
**Scaling:** skip it if any condition fails or if legs are heavy from Monday's TM test. Dropped, not moved. Week total then is 13.5.
**Note:** it makes Tue-Wed-Thu three runs in a row, one hard; Galloway's 48 h is not met (§4.8, recorded).

Signed: wendler, glassman, bare, first

## Wed 01-13 (HARD)
### Run (2.5 mi tempo) [first]
Plan RPE 7, whole session.
**Purpose:** W3's tempo a half mile longer, continuous at 10k pace. Wednesday's only hard session, in place of 3 x 8 min.
**Prescription:** total 3.5 mi.
- Short warmup: 0.5 mi easy, then 3 x 20 s relaxed pick-ups.
- Main: **2.5 mi continuous at `{{P10k}}` s/mi**, the fast limit; RPE 6-7, band `{{P10k}}` to `{{1.04*P10k}}`. Above RPE 7, slow down, past the band if needed. Same course as W3 if possible.
- Short cooldown: 0.5 mi easy.
**Minutes:** about 36 (main about 21-22).
**Scaling:** if RPE 7 is slower than `{{1.04*P10k}}` in mile 1, stay at RPE 6-7 and ignore pace. Heavy legs from Monday's TM test: 2 mi. Pain: stop.
**Log:** each split, RPE, label HARD. Compare RPE at the same pace with W3; it changes no pace.
**Why:** FIRST's short tempo at 10K pace (§5); shorter than its 3-4 mi [INFERENCE].

Signed: first

## Thu 01-14 (easy)
### Run [first]
**Purpose:** easy miles after the tempo.
**Prescription:** 2.5 mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 25-28.
**Scaling:** legs heavy: 1.5 mi or the bike.

### Skill (practice, 8 min) [glassman]
Purpose: longer sets before the recovery week.
Ring dips 3 x {{MAX(2,FLOOR(0.6*DIP,1))}}; HSPU 3 x {{MAX(1,FLOOR(0.6*HSPU,1))}}; L-sit 3 x {{MAX(5,FLOOR(0.65*LSIT,1))}} s. RPE 6 or less; stop when a rep slows.
Scaling: if a baseline is blank or 0, use feet-assisted ring dips x 5 for dips, pike push-ups x 5 for HSPU, tuck holds x 10 s for L-sit; same number of sets. Otherwise one rep fewer, then one set fewer. Pain: skip.

### Accessory [bare]
**Purpose:** trunk only, as W1.
**Prescription:** side plank 1 x 30 s/side.
**Minutes:** 2.
**Scaling:** skip if the L-sit work left the trunk tired.

Signed: first, glassman, bare

## Fri 01-15 (HARD)
### Lift: Deadlift (TM test) [wendler]
**Purpose:** TM test on the deadlift, two days after the tempo.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main:** 5 @ {{MROUND(0.70*TM_dl_c2,5)}}, 5 @ {{MROUND(0.80*TM_dl_c2,5)}}, 5 @ {{MROUND(0.90*TM_dl_c2,5)}}, rest 2 min; rest 3 min, then **{{MROUND(1.00*TM_dl_c2,5)}} for reps, stop at 5**. Log the clean reps as `reps7_dl`. No FSL, no Jokers.

**Read it:** 3 or more clean reps is a pass; 5 is the target and the end of the set. Under 3 is a fail. Set `hold2_dl` to 1 if any Leader 2 rep was missed or ugly. Leave `reps7_dl` blank if the session was skipped. TM_dl_c3 = {{IF(ISBLANK(reps7_dl),TM_dl_c2,IF(reps7_dl<3,FLOOR(0.9*TM_dl_c2,5),IF(hold2_dl=1,TM_dl_c2,TM_dl_c2+10)))}}.

**Minutes:** About 14 of 40. Short metcon follows, no hinge (glassman).

**Scaling:** Stop at the first rep that slows badly or loses form; it does not count. No missed reps, and use safeties on squat and press. If a ramp set (70, 80, 90) is not clean, skip the 100% set and record `reps7_dl` as 0. If the test session is skipped, TM_c3 = TM_c2 for that lift.

### Metcon (short; after TM test deadlift) [glassman]
Planned session RPE 6.
Purpose: light breathing, no hinge, no squat.
For time, cap 8 min: 3 rounds of 8 burpees, 8 DB push press (35s), 0.15 mi bike.
Minutes 5–7. Scale: step burpees, DB 25s. Score time.

Signed: wendler, glassman

## Sat 01-16 (easy)
### Run [first]
**Purpose:** the longest run so far.
**Prescription:** `{{MIN(7.5, 1.10*longest_30d)}}` mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 76-83. Carry water.
**Scaling:** Friday's deadlift TM test left the back or hamstrings tight: stop at 5.5 mi or use the bike.

Signed: first
