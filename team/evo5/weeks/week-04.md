# Week 4 (Mon 2026-12-21 to Sat 2026-12-26)

## Every session
After every session write three things: how hard the whole session felt (session RPE, 0–10) times its minutes, the label it was meant to have (EASY or HARD), and on easy runs whether you could speak in full sentences. Easy means RPE 4 or less; the ceiling is {{1.18*P10k}} s/mi, and the talk test overrides it. There is no such thing as too slow on an easy day. If an easy run went above 4, run the next one slower. If your effort reps faded more than 5%, or a hard day felt 2 RPE above plan, on two hard days in a row, the next Friday metcon (or Monday's, if that Friday has none) becomes easy practice, then carry on. A missed session is dropped, never doubled. The thresholds are coaching judgment, not tested numbers.
Signed: seiler

## Mon 12-21 (HARD)
### Lift: Squat [wendler]
**Purpose:** First week of Leader 2 on the new TM, back at 65/75/85; FSL drops to 3 to line up with the running cutback. The mile is Wed.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.65*TM_squat_c2,5)}}, 5 @ {{MROUND(0.75*TM_squat_c2,5)}}, 5 @ {{MROUND(0.85*TM_squat_c2,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.65*TM_squat_c2,5)}}. Rest 60-90 s.

**Minutes:** 16-17 of 40. Short metcon follows (glassman).

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Metcon (short) [glassman]
Planned session RPE (whole day): 6.
Purpose: shoulder-to-overhead cycling, grip and midline; leg-light before Wed mile.
For time, cap 8 min: 3 rounds of 9 shoulder-to-overhead at {{MROUND(0.5*CJ,5)}} lb and 9 toes-to-bar.
Minutes: 4–6. First round unbroken overhead; toes-to-bar in sets of 3+. Scale: load, then 2 rounds, then hanging knee raises. Score time.

Signed: wendler, glassman

## Tue 12-22 (easy)
### Lift: Press [wendler]
**Purpose:** Light press week on the new TM, FSL 3 sets.

**Warmup:** In the 10-min warmup: 3x5 bar-to-moderate warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.65*TM_press_c2,5)}}, 5 @ {{MROUND(0.75*TM_press_c2,5)}}, 5 @ {{MROUND(0.85*TM_press_c2,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.65*TM_press_c2,5)}}. Rest 60-90 s.

**Minutes:** 14-15 of 40. Then skill (glassman, 8), then bare's superset.

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Skill (cutback, 8 min) [glassman]
Purpose: cutback: keep the pattern, shed fatigue before the mile.
3 x {{FLOOR(0.47*PU,1)}} strict, rest 75 s. Record weekly total: checkpoint 1. RPE 6 or less; stop when a rep slows.
Scaling: one rep fewer per set, then one set fewer, then ring rows at the same reps.

### Accessory [bare]
**Purpose:** reduced week; arrive fresh for Wednesday's mile.
**Prescription:** 2 rounds: row `{{ROW_W3}}` x 8; floor press `{{FP_W3}}` x 8. RPE 7 or less; no load increase, no tempo.
**Minutes:** 8.
**Scaling:** one-arm DB row, free hand on the box, if the back is tired; skip if sleep was poor.

Signed: wendler, glassman, bare

## Wed 12-23 (HARD)
### Run (mile test, 2026-12-23) [hinshaw]
Purpose: measure the mile fresh. It replaces the estimated Tmile and gives the 400-to-mile fatigue factor.
Plan RPE 9-10.
Tue 12/22: no running, no leg work beyond warmup; upper-body as written. Cut Bare's accessory if sleep was poor.
Where: measured 400 m track if clear, else rec-center indoor track. Not a treadmill, not hills. 1 mile is 4 laps plus 9.34 m. Record track, surface, temperature and shoes; use the same at the retest.
- Warmup, 18 min: 1200 m easy jog, 4 min drills, 4 x (100 m stride, 100 m walk), the last two strides near the opening lap pace. Then 3 min walking.
- Main: 1 mile all-out (1609.34 m). Opening 400 {{400*Tmile/1609.34}} s on the provisional Tmile, at most 1 s faster; hold it through 800; race the rest. Record each 400 split.
- Cooldown, 8 min: 400 m easy jog and walking.

Total 2.5 mi (1200 + 800 + 1609 + 400 m), about 32 min.
Scale: none; it is a test. Ill: no session. Sore or unsafe ground: 2.5 mi easy instead. In each case the mile moves once to W6 Wed, and Tmile stays the estimate until then. [INFERENCE]

Checkpoint W4: Tmile = the measured time, used from W5. FF_s = {{ln(Tmile/T400)/ln(1609.34/400)-1}}. The bands are my reading of the 20–22% target [INFERENCE]:
- FF_s above 0.22: aerobic limiter. Protect the Wed long reps, tempo and easy miles; if a week must lose something, cut reps in my sessions first.
- 0.20 to 0.22: balanced. No change.
- Below 0.20: speed is the larger limiter. Protect my paced sessions at their pace.
Emphasis changes; the calendar and miles do not.

Signed: hinshaw

## Thu 12-24 (easy)
### Run [first]
**Purpose:** cutback week; easy miles the day after the mile test, nothing to prove.
**Prescription:** 2.5 mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 25-28.
**Scaling:** Calves or hamstrings tight after the mile: walk 20 min instead. 12/24: dropped if the day is lost.

### Skill (practice, 6 min) [glassman]
Purpose: cutback: positions only.
Ring dips 2 x {{MAX(2,FLOOR(0.5*DIP,1))}}; HSPU 2 x {{MAX(1,FLOOR(0.5*HSPU,1))}}; L-sit 2 x {{MAX(5,FLOOR(0.5*LSIT,1))}} s. RPE 6 or less; stop when a rep slows.
Scaling: if a baseline is blank or 0, use feet-assisted ring dips x 5 for dips, pike push-ups x 5 for HSPU, tuck holds x 10 s for L-sit; same number of sets. Otherwise one rep fewer, then one set fewer. Pain: skip.

### Accessory [bare]
**Purpose:** trunk only, as W1.
**Prescription:** side plank 1 x 30 s/side.
**Minutes:** 2.
**Scaling:** skip freely (12/24).

Signed: first, glassman, bare

## Fri 12-25 (lift only, not a hard day)
### Lift: Deadlift [wendler]
**Purpose:** Christmas Day, light deadlift on the new TM, two days after the mile.

**Warmup:** 8 min: general warmup, then 3x5 warm-up sets. No box jumps: the holiday session is 30 minutes.

**Main (5's PRO, no extra reps):** 5 @ {{MROUND(0.65*TM_dl_c2,5)}}, 5 @ {{MROUND(0.75*TM_dl_c2,5)}}, 5 @ {{MROUND(0.85*TM_dl_c2,5)}}. Rest 2 min.

**FSL:** 3x5 @ {{MROUND(0.65*TM_dl_c2,5)}}. Rest 60-90 s.

**Minutes:** About 17 of lifting; about 30 all in (warmup trimmed to 8, cooldown 5). Lift only: no metcon, no accessories.

**Scaling:** Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; TM then holds (shape §8). If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last. If skipped: no make-up; W4 is not a gate for the next cycle.

Signed: wendler

## Sat 12-26 (easy)
### Run [first]
**Purpose:** cutback long run; arrive at W5 fresh.
**Prescription:** `{{MIN(5, 1.10*longest_30d)}}` mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 50-55.
**Scaling:** legs heavy or anything tight from the mile: 4 mi or the bike. If the holiday leaves no hour, run what fits and make up nothing.

**Checkpoint W4 (first):** every easy run at RPE 4 or less, no pain, no long run missed for pain or illness (skiing, travel or a holiday is not a failure): month 2 as signed. Otherwise the month 2 checkpoint line applies.

Signed: first
