# Week 6 (Mon 2027-01-04 to Sat 2027-01-09)

## Every session
After every session write three things: how hard the whole session felt (session RPE, 0–10) times its minutes, the label it was meant to have (EASY or HARD), and on easy runs whether you could speak in full sentences. Easy means RPE 4 or less; the ceiling is {{1.18*P10k}} s/mi, and the talk test overrides it. There is no such thing as too slow on an easy day. If an easy run went above 4, run the next one slower. If your effort reps faded more than 5%, or a hard day felt 2 RPE above plan, on two hard days in a row, the next Friday metcon (or Monday's, if that Friday has none) becomes easy practice, then carry on. A benchmark that day is skipped, not moved. W11–13 retests are the exception: they go ahead unless there is pain or rules-return.md drops them. A missed session is dropped, never doubled. The thresholds are coaching judgment, not tested numbers.
Signed: seiler

## Mon 01-04 (HARD)
### Lift: Squat [wendler]
**Purpose:** Heaviest Leader 2 squats at five clean reps. FSL is 3 sets, not 5: 24 clean and jerks follow and Wed is the paced ladder.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.75*TM_squat_c2,5)}}, 5 @ {{MROUND(0.85*TM_squat_c2,5)}}, 5 @ {{MROUND(0.95*TM_squat_c2,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.75*TM_squat_c2,5)}}. Rest 60-90 s.

**Minutes:** 16-17 of 40. Metcon follows, 18 cap (glassman).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set and log it; do not chase it. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last. Any missed or ugly Leader 2 rep holds TM_c3 at TM_c2 even if the W7 test passes (shape §8).

### Metcon (mid, 18 cap; after squat FSL 3x5) [glassman]
Planned session RPE 8.
Purpose: barbell cycling at 0.6 CJ, then midline and bike.
A. EMOM 8 min: 3 power clean and jerk at {{MROUND(0.6*CJ,5)}} lb. Keep each set under 20 s; drop to 2 reps if sets slow. B. Rest 2 min. C. 3 rounds for time, cap 6 min: 10 toes-to-bar, 0.2 mi bike.
Minutes: 16–18 total. Scale: load, then 2 reps per minute, then 8 toes-to-bar or hanging knee raises. Score C's time; note A's load.

Signed: wendler, glassman

## Tue 01-05 (easy)
### Lift: Press [wendler]
**Purpose:** Heaviest Leader 2 press, full FSL.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.75*TM_press_c2,5)}}, 5 @ {{MROUND(0.85*TM_press_c2,5)}}, 5 @ {{MROUND(0.95*TM_press_c2,5)}}. Rest 2 min.

**FSL:** 5x5 @ {{MROUND(0.75*TM_press_c2,5)}}. Rest 60-90 s.

**Minutes:** Up to 20 of 40. Then skill (glassman, 8), then bare's superset 12; bare drops to 2 rounds if this runs over.

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set and log it; do not chase it. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last. Any missed or ugly Leader 2 rep holds TM_c3 at TM_c2 even if the W7 test passes (shape §8).

### Skill (pull-up ladder, 8 min) [glassman]
Purpose: peak pulling volume of the block.
6 x {{FLOOR(0.55*PU,1)}} strict, rest 60–75 s. Last two sets may be 1 rep fewer. Stop at 8 min; unfinished sets are dropped. RPE 6 or less; stop when a rep slows.
Scaling: one rep fewer per set, then one set fewer, then ring rows at the same reps.

### Accessory [bare]
**Purpose:** top of the Leader dose.
**Prescription:** as W5, row `{{ROW_W6}}`, floor press `{{FP_W6}}`. Dumbbells add a 1 s pause with the upper arms on the floor if W5 reached 10 on every set with the 3 s lowering.
**Minutes:** 12; 2 rounds if press runs past 20.
**Scaling:** 2 rounds if Mon or the pull-up ladder left the elbows or grip tired.

Signed: wendler, glassman, bare

## Wed 01-06 (HARD)
### Run (descending ladder) [hinshaw]
**Purpose:** the first full paced session: hold mile gear as rest shrinks with rep length. Recovery is the second measure.
**Where:** 400 m track or measured flat ground; another lap length is fine, with {{d*Tmile/1609.34}}. Planned RPE 8.
- **Warmup, 17 min:** 1200 m easy jog, 4 min drills, 4 x (100 m stride, 100 m walk).
- **Main, about 32 min, 2 rounds:** 600 in {{600*Tmile/1609.34}} s, rest 2:00; 400 in {{400*Tmile/1609.34}} s, rest 1:30; 300 in {{300*Tmile/1609.34}} s, rest 1:00; 200 in {{200*Tmile/1609.34}} s, rest 0:30; then 800 m easy jog. Rests standing or walking in place.
- **Cooldown, 5 min:** 640 m easy jog.

Total 4.5 mi (1200 + 800 + 3000 + 1600 + 640 m), about 54 min.
**Rule of the day:** the first 600 is the control. If it feels like racing, you are too fast.
**Log:** every split, and the time of each 800 jog. A slower second jog means the first round cost too much.
**Scaling:** legs heavy from Monday's squats and FSL: 1 round, then the 800 jog, then easy to 4.5 mi. Pace out of reach: the two-rep rule applies; after two reps more than 3% slow, cool down and report it. If time is short, drop cooldown distance first.
**If the W4 mile was not run:** it goes here in place of the ladder, with W4's instructions, 2.5 mi.

Signed: hinshaw

## Thu 01-07 (easy)
### Run [first]
**Purpose:** easy miles after Hinshaw's paced session; keep the legs light for Diane tomorrow.
**Prescription:** 2.5 mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 25-28.
**Scaling:** calves or hamstrings sore: 1.5 mi, or the bike at the same minutes.
**Note:** week total 4.5 + 2.5 + 7 = 14. If the W4 mile was missed, Wed becomes that mile (hinshaw, 2.5 mi); the week is then 12 and Thu and Sat stand.

### Skill (practice, 8 min; short: Diane is tomorrow) [glassman]
Purpose: dips and L-sit only, pressing saved for Diane.
Ring dips 2 x {{MAX(2,FLOOR(0.55*DIP,1))}}; L-sit 3 x {{MAX(5,FLOOR(0.6*LSIT,1))}} s. No HSPU: Diane is Fri. RPE 6 or less; stop when a rep slows.
Scaling: if a baseline is blank or 0, use feet-assisted ring dips x 5 for dips, pike push-ups x 5 for HSPU, tuck holds x 10 s for L-sit; same number of sets. Otherwise one rep fewer, then one set fewer. Pain: skip.

### Accessory [bare]
**Purpose:** trunk only, as W1.
**Prescription:** side plank 2 x 30 s/side.
**Minutes:** 4.
**Scaling:** skip if the L-sit work left the trunk tired.

Signed: first, glassman, bare

## Fri 01-08 (HARD)
### Lift: Deadlift [wendler]
**Purpose:** Heaviest Leader 2 deadlifts; Diane's 45 deadlifts replace FSL, so nothing else hinges today. Sat stays easy: shorten it or take the bike if back or hamstrings are heavy.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.75*TM_dl_c2,5)}}, 5 @ {{MROUND(0.85*TM_dl_c2,5)}}, 5 @ {{MROUND(0.95*TM_dl_c2,5)}}. Rest 2 min.

**Minutes:** 10-11 of 40. Diane follows (glassman).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set and log it; do not chase it. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last. Any missed or ugly Leader 2 rep holds TM_c3 at TM_c2 even if the W7 test passes (shape §8).

### Diane (replaces FSL; after deadlift main sets) [glassman]
Planned session RPE 9 (test).
21-15-9: deadlift 225 and handstand push-ups (strict standard unless you log kipping). Purpose: benchmark, last 8:31 (2024). Log the HSPU style; DIANE = time. After main sets only, so not fresh. 225 is {{ROUND(100*225/RM_dl,0)}}% of your deadlift.
Scale, in order: deadlift load {{MROUND(0.6*RM_dl,5)}}; HSPU to ab-mats or pike push-ups if your HSPU set is under 8; volume 15-12-9. Keep each deadlift set to a load you can hold with a flat back; stop deadlifts if position goes. Cap 12 min. Sat: easy, shorten or bike if back or hamstrings are heavy.

Signed: wendler, glassman

## Sat 01-09 (easy)
### Run [first]
**Purpose:** endurance; the first 7 mi run of the block.
**Prescription:** `{{MIN(7, 1.10*longest_30d)}}` mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 71-77.
**Scaling:** the day after Diane. Back or hamstrings heavy: stop at 5 mi or use the bike.

Signed: first
