# Week 3 (Mon 2026-12-14 to Sat 2026-12-19)

## Every session
After every session write three things: how hard the whole session felt (session RPE, 0–10) times its minutes, the label it was meant to have (EASY or HARD), and on easy runs whether you could speak in full sentences. Easy means RPE 4 or less; the ceiling is {{1.18*P10k}} s/mi, and the talk test overrides it. There is no such thing as too slow on an easy day. If an easy run went above 4, run the next one slower. If your effort reps faded more than 5%, or a hard day felt 2 RPE above plan, on two hard days in a row, the next Friday metcon (or Monday's, if that Friday has none) becomes easy practice, then carry on. A missed session is dropped, never doubled. The thresholds are coaching judgment, not tested numbers.
Signed: seiler

## Mon 12-14 (HARD)
### Lift: Squat [wendler]
**Purpose:** Heaviest Leader 1 squats at five clean reps; FSL is 3 sets to make room for the long metcon.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.75*TM_squat_c1,5)}}, 5 @ {{MROUND(0.85*TM_squat_c1,5)}}, 5 @ {{MROUND(0.95*TM_squat_c1,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.75*TM_squat_c1,5)}}. Rest 60-90 s.

**Minutes:** 16-17 of 40. Long metcon, about 20 (glassman).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Metcon (long ~20; FSL 3x5) [glassman]
Planned session RPE (whole day): 8.
Purpose: time priority triplet, moderate; carry barbell cycling into breathing.
20 min AMRAP: 0.3 mi bike, 6 hang power cleans at {{MROUND(0.5*CJ,5)}} lb, {{FLOOR(0.3*PU,1)}} strict pull-ups.
Target even rounds; aim first and last round within 15 s. Cleans unbroken. Scale: load, then 16 min, then ring rows. Score rounds + reps.

Signed: wendler, glassman

## Tue 12-15 (easy)
### Lift: Press [wendler]
**Purpose:** Heaviest Leader 1 press, plus the full FSL dose.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.75*TM_press_c1,5)}}, 5 @ {{MROUND(0.85*TM_press_c1,5)}}, 5 @ {{MROUND(0.95*TM_press_c1,5)}}. Rest 2 min.

**FSL:** 5x5 @ {{MROUND(0.75*TM_press_c1,5)}}. Rest 60-90 s.

**Minutes:** up to 20 of 40. Then skill (glassman, 8), then bare's superset 12; bare drops to 2 rounds if this runs over.

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Skill (pull-up ladder, 8 min) [glassman]
Purpose: more reps per set at the same feel.
5 x {{FLOOR(0.47*PU,1)}} strict, rest 60–75 s. Add 1 rep in the last set if it moves well. RPE 6 or less; stop when a rep slows.
Scaling: one rep fewer per set, then one set fewer, then ring rows at the same reps.

### Accessory [bare]
**Purpose:** progress one lever, row load or floor press reps.
**Prescription:** 3 rounds: row `{{ROW_W3}}` x 8-10; floor press `{{FP_W3}}` x 8-10; dumbbells, add a 3 s lowering if every set reached 10 last time. RPE 8.
**Minutes:** 12; 2 rounds if press FSL 5x5 runs past 20.
**Scaling:** as W1.

Signed: wendler, glassman, bare

## Wed 12-16 (HARD)
### Run (2 mi tempo) [first]
**Purpose:** sustained, unbroken work at 10k pace, and practice in holding it. Wednesday's only hard session; it replaces 4 x 6 min.
**Prescription:** total 3.25 mi. Plan RPE 7, whole session.
- Warmup: 0.75 mi easy, then 3 x 20 s relaxed pick-ups.
- Main: **2 mi continuous at `{{P10k}}` s/mi**, which is the fast limit. RPE 6-7. Allowed band `{{P10k}}` to `{{1.04*P10k}}`. Above RPE 7, slow down, past the band if needed. Do not race it.
- Cooldown: 0.5 mi easy.
**Minutes:** about 36 (main about 17-18).
**Scaling:** if RPE 7 is slower than `{{1.04*P10k}}` in mile 1, stay at RPE 6-7 and ignore pace for the rest. Heavy legs from Mon: 1.5 mi. Pain: stop.
**Log:** each mile's split, RPE, label HARD.
**Why:** FIRST's short tempo is run at 10K pace (§5); 2 mi is shorter than its 3-4 [INFERENCE].

Signed: first

## Thu 12-17 (easy)
### Run [first]
**Purpose:** easy miles after the tempo.
**Prescription:** 2.3 mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 23-25.
**Scaling:** legs heavy: slower, walk breaks; the bike at the same minutes if sore.
**Note:** Friday's metcon carries 0.45 mi (3 x 0.15 mi), taken from this run. Week total 3.25 + 2.3 + 0.45 + 6 = 12.

### Skill (practice, 8 min) [glassman]
Purpose: first sets sized by the W2 baselines.
Ring dips 3 x {{MAX(2,FLOOR(0.5*DIP,1))}}; HSPU 3 x {{MAX(1,FLOOR(0.5*HSPU,1))}}; L-sit 3 x {{MAX(5,FLOOR(0.5*LSIT,1))}} s. RPE 6 or less; stop when a rep slows.
Scaling: if a baseline is blank or 0, use feet-assisted ring dips x 5 for dips, pike push-ups x 5 for HSPU, tuck holds x 10 s for L-sit; same number of sets. Otherwise one rep fewer, then one set fewer. Pain: skip.

### Accessory [bare]
**Purpose:** trunk only, as W1.
**Prescription:** side plank 2 x 30 s/side.
**Minutes:** 4; 0 if the 2.3 mi run takes over 28.
**Scaling:** skip if the L-sit work left the trunk tired.

Signed: first, glassman, bare

## Fri 12-18 (HARD)
### Lift: Deadlift [wendler]
**Purpose:** Heaviest Leader 1 deadlift. FSL is 3 sets, not the 5 of agree-lifting, because a running metcon follows and Sat is the long run.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.75*TM_dl_c1,5)}}, 5 @ {{MROUND(0.85*TM_dl_c1,5)}}, 5 @ {{MROUND(0.95*TM_dl_c1,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.75*TM_dl_c1,5)}}. Rest 60-90 s.

**Minutes:** 16-17 of 40. Pacing-run metcon follows, 8-11 (glassman, hinshaw).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last. If skipped: no make-up; TM_dl_c2 = TM_dl_c1.

### Metcon (mid; with pacing run; after deadlift FSL 3x5) [glassman]
Planned session RPE 7. Gear and pace: hinshaw.
Purpose: pacing under fatigue, not threshold dose.
3 rounds for time: 0.15 mi run in {{0.15*P10k}} s (treadmill {{3600/P10k}} mph), {{FLOOR(0.5*PU,1)}} strict pull-ups, 10 DB push press (35s).
Minutes: 8–11. Runs on pace, not faster; lose time on the rest, not the run. Scale: DB 25s, then ring rows, then 2 rounds. Score total time and each run split. Run total 0.45 mi; if legs or back are heavy, skip the runs and bike 0.3 mi each.
Run condition (agree-running.md): the runs stand only if every run so far in the block's last two weeks was completed pain-free; otherwise bike 0.3 mi for each.

### Run (gear note for the metcon, 3 x 0.15 mi) [hinshaw]
**Purpose:** hold one known pace while tired. Pacing practice, not a threshold dose, so the runs stay short.
**Gear:** P10k. Each 0.15 mi in {{0.15*P10k}} s, treadmill {{3600/P10k}} mph. Set the belt before the round, step on at speed, time from step-on.
**Warmup:** inside the session's 10 min, on the bike, so no extra miles. After deadlifts, one 10 s step-on at the set speed.
**Pace rule:** do not run faster than the target, even if you feel good. More than 1 s fast: slow the next. More than 3% slow on two runs: bike 0.3 mi for the rest.
**Minutes:** inside Glassman's 8-11. **Planned RPE:** runs 6; the session is his 7.
**Log:** every run split. Drift = last split minus first.
**Run condition (agree-running.md):** run only if every run in the last two weeks was completed pain-free; otherwise bike 0.3 mi for each. Also the bike if the W1 or W2 Wed was dropped or reduced for illness.
**Scaling:** heavy legs or back: bike 0.3 mi per run.

Signed: wendler, glassman, hinshaw

## Sat 12-19 (easy)
### Run [first]
**Purpose:** the longest run of month 1.
**Prescription:** `{{MIN(6, 1.10*longest_30d)}}` mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 60-66.
**Scaling:** If Fri's deadlift left the back or hamstrings tight, stop at 4.5 mi or use the bike.

Signed: first
