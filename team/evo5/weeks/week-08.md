# Week 8 (Mon 2027-01-18 to Sat 2027-01-23)

## Every session
After every session write three things: how hard the whole session felt (session RPE, 0–10) times its minutes, the label it was meant to have (EASY or HARD), and on easy runs whether you could speak in full sentences. Easy means RPE 4 or less; the ceiling is {{1.18*P10k}} s/mi, and the talk test overrides it. There is no such thing as too slow on an easy day. If an easy run went above 4, run the next one slower. If your effort reps faded more than 5%, or a hard day felt 2 RPE above plan, on two hard days in a row, the next Friday metcon (or Monday's, if that Friday has none) becomes easy practice, then carry on. A benchmark that day is skipped, not moved. W11–13 retests are the exception: they go ahead unless there is pain or rules-return.md drops them. A missed session is dropped, never doubled. The thresholds are coaching judgment, not tested numbers.
Signed: seiler

## Mon 01-18 (lift and practice, not a hard day)
### Lift: Squat [wendler]
**Purpose:** First Anchor week: the new TM at light percentages, five reps and no more. Lines up with the running cutback; the 400 is Wed.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (Anchor 1, minimum reps: stop at 5):** 5 @ {{MROUND(0.65*TM_squat_c3,5)}}, 5 @ {{MROUND(0.75*TM_squat_c3,5)}}, 5 @ {{MROUND(0.85*TM_squat_c3,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.65*TM_squat_c3,5)}}. Rest 60-90 s.

**Minutes:** 16-17 of 40. Easy skill practice follows (glassman).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set and log it; do not chase it. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Skill practice, not a metcon (RPE 4 or less; after squat) [glassman]
Purpose: recovery week barbell technique.
8 min EMOM: 2 power clean and jerk at {{MROUND(0.5*CJ,5)}} lb, full attention to positions; then 4 x 20 s handstand wall hold. No clock score. Scaling: 1 rep, then an empty bar; wall hold to pike hold.

Signed: wendler, glassman

## Tue 01-19 (easy)
### Lift: Press [wendler]
**Purpose:** First Anchor press, minimum reps.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main (Anchor 1, minimum reps: stop at 5):** 5 @ {{MROUND(0.65*TM_press_c3,5)}}, 5 @ {{MROUND(0.75*TM_press_c3,5)}}, 5 @ {{MROUND(0.85*TM_press_c3,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.65*TM_press_c3,5)}}. Rest 60-90 s.

**Minutes:** 14-15 of 40. Then skill (glassman, 8), then bare's superset (2 sets).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set and log it; do not chase it. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Skill (cutback, 8 min) [glassman]
Purpose: cutback, and checkpoint 2.
3 x {{FLOOR(0.5*PU,1)}} strict, rest 75 s. Log total: checkpoint 2. RPE 6 or less; stop when a rep slows.
Scaling: one rep fewer per set, then one set fewer, then ring rows at the same reps.

### Accessory [bare]
**Purpose:** learn the new menu in a reduced week; set VPU_W8 and ROWH_W8.
**Prescription:** close-hand push-up, feet on the box, 2 x 6-8, then barbell row 2 x 6-8. Build up in one or two light sets, work sets at RPE 7, one or two reps short of W9's effort. Log load, reps, RPE.
**Minutes:** 10.
**Scaling:** shoulders or wrists complain in the close position: hands wider. Under 6 reps with no vest: feet on the floor. Back tired: one-arm DB row, free hand on the box.

Signed: wendler, glassman, bare

## Wed 01-20 (HARD)
### Run (max 400) [hinshaw]
**Purpose:** a fresh 400 to update T400, in the reduced week. It is this week's only maximal run.
**Where:** measured 400 m track if clear, else rec-center indoor track; not a treadmill. Record track, surface, temperature and shoes. Planned RPE 8 for the session.
- **Warmup, 20 min:** 1200 m easy jog, 4 min drills, 4 x (100 m stride, 100 m walk), the last two near 400 speed. Walk 3 min.
- **Main:** one 400 all-out. First 200 in {{T400/2}} s or up to 1 s faster, then hold form to the line. Record the 200 split.
- **Recovery, 10 min:** 400 m walking and easy jogging.
- **Easy running, about 8 min:** 1200 m at the easy ceiling or slower, talk test.

Total 2.5 mi (1200 + 800 + 400 + 400 + 1200 m), about 39 min.
**Scaling:** none for the test. Ill: no session. Tight hamstring or calf, or unsafe ground: 2.5 mi easy. In each case no 400, T400 stays {{T400}} [INFERENCE]. Do not repeat it this week; Row 5k is Friday.
**Checkpoint W8:** a clean run (full effort, measured track, no tightness) becomes T400 for the W10 Bombolini. Tmile and P10k do not change.

Signed: hinshaw

## Thu 01-21 (easy)
### Run [first]
**Purpose:** cutback week's easy miles, the day after the max 400.
**Prescription:** 3.5 mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 35-39.
**Cut stated:** the hour holds run 39 + cooldown 5 + transition 5, leaving about 11 min: skill 5 and Bare's trunk work 2 fit (56). If the run passes 39 min, trunk work goes first, then skill.
**Scaling:** hamstrings or calves tight after the 400: 2 mi or the bike.

### Skill (practice, 5 min; yields if the run takes over 39 min) [glassman]
Purpose: cutback the day after the max 400.
Ring dips 2 x {{MAX(2,FLOOR(0.5*DIP,1))}}; HSPU 2 x {{MAX(1,FLOOR(0.5*HSPU,1))}}. RPE 6 or less; stop when a rep slows.
Scaling: if a baseline is blank or 0, use feet-assisted ring dips x 5 for dips, pike push-ups x 5 for HSPU, tuck holds x 10 s for L-sit; same number of sets. Otherwise one rep fewer, then one set fewer. Pain: skip.

### Accessory [bare]
**Purpose:** trunk only, as W1.
**Prescription:** dead bug 1 x 8/side.
**Minutes:** 2.
**Scaling:** skip if the 3.5 mi run takes over 39 min.

Signed: first, glassman, bare

## Fri 01-22 (HARD, rec center)
### Lift: Deadlift [wendler]
**Purpose:** First Anchor deadlift, minimum reps, no FSL so the row is not chasing a tired hinge. Record the row as after deadlift.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (Anchor 1, minimum reps: stop at 5):** 5 @ {{MROUND(0.65*TM_dl_c3,5)}}, 5 @ {{MROUND(0.75*TM_dl_c3,5)}}, 5 @ {{MROUND(0.85*TM_dl_c3,5)}}. Rest 2 min.

**Minutes:** 10-11 of 40. Row 5k follows (glassman). At the rec center: lift there.

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set and log it; do not chase it. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Row 5k at rec center (test, after deadlift main sets) [glassman]
Planned session RPE 9.
Purpose: the missing row number, in the recovery week.
5,000 m row for time; even splits. ROW5K = time; history 19:15 (2023), 20:10. Not fresh (after deadlift). After deadlifts, 4 min easy row with 3 short surges. No rower: 12 min easy AMRAP of 6 push-ups, 6 ab-mat sit-ups, 0.2 mi bike at RPE 4, no test; the day is then easy. Scaling: back tight after deadlifts, use the no-rower version.

Signed: wendler, glassman

## Sat 01-23 (easy)
### Run [first]
**Purpose:** cutback long run after Row 5k; arrive at W9 fresh.
**Prescription:** `{{MIN(6, 1.10*longest_30d)}}` mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 60-66.
**Scaling:** legs heavy: 4.5 mi.

**Checkpoint W8 (first):** all easy runs at RPE 4 or less, no pain, no long run missed for pain or illness: W9-W11 as signed. Otherwise every long run in W9-W11 is `MIN(planned, last_completed_long, 1.10*longest_30d)`, everything else as written. The 10k is W12.

Signed: first
