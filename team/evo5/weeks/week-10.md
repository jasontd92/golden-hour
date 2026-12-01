# Week 10 (Mon 2027-02-01 to Sat 2027-02-06)

## Every session
After every session write three things: how hard the whole session felt (session RPE, 0–10) times its minutes, the label it was meant to have (EASY or HARD), and on easy runs whether you could speak in full sentences. Easy means RPE 4 or less; the ceiling is {{1.18*P10k}} s/mi, and the talk test overrides it. There is no such thing as too slow on an easy day. If an easy run went above 4, run the next one slower. If your effort reps faded more than 5%, or a hard day felt 2 RPE above plan, on two hard days in a row, the next Friday metcon (or Monday's, if that Friday has none) becomes easy practice, then carry on. A benchmark that day is skipped, not moved. W11–13 retests are the exception: they go ahead unless there is pain or rules-return.md drops them. A missed session is dropped, never doubled. The thresholds are coaching judgment, not tested numbers.
Signed: seiler

## Mon 02-01 (HARD, rec center)
### Lift: Squat [wendler]
**Purpose:** Squat 5/3/1 week, main sets and PR set only. MI #3 takes the rest of the time. No Joker.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main:** 5 @ {{MROUND(0.75*TM_squat_c3,5)}}, 3 @ {{MROUND(0.85*TM_squat_c3,5)}}, then **PR set @ {{MROUND(0.95*TM_squat_c3,5)}}: at least 1, target {{MIN(8,MAX(1,ROUNDUP(ROUND(30*(RM_squat/MROUND(0.95*TM_squat_c3,5)-1),1),0)))}} reps**. Rest 2 min, 3 before the PR set. Reaching the target ends the set; stop earlier with one rep left in the tank. Log load and reps; e1RM = w*r*0.0333 + w.

**Rec center:** if it is not available and the fallback metcon is used, lift at home, same sets, still no FSL.

**Minutes:** 13-14 of 40. MI #3 follows at the rec center (glassman); lift there.

**Scaling:** Every rep clean, bar speed steady. Stop a set when a rep slows badly or form breaks; never miss. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Most Improved WOD #3 at rec center (after squat main sets, no FSL; long) [glassman]
Planned session RPE 9 (test).
4 rounds for time: 500 m row, 25 ab-mat sit-ups, 400 m run, 15 hand-release push-ups. History 21:43 (2022), 21:45 (Nov 2026, rec center while traveling). Purpose: mixed work with running. Runs by feel, splits logged; 1.0 mi run total counts in weekly miles. Not fresh (after squat). If the shape §10 trigger fired in W9, this Monday uses the fallback. If it fired by W9 Wed, W9 Fri is also easy practice; if it fired on W9 Fri, W10 Fri is easy practice. MI3 = time.
Fallback (no rec center, or trigger): 20 min AMRAP: 0.3 mi bike, 15 ab-mat sit-ups, 8 DB hang power cleans (35s).
Run condition (agree-running.md): only if every run of W8-W9 was completed pain-free; otherwise use the fallback.
Scaling: 3 rounds, then 300 m runs, then knee push-ups; log it as scaled.

Signed: wendler, glassman

## Tue 02-02 (easy)
### Lift: Press [wendler]
**Purpose:** Press 5/3/1 week. It follows MI #3's 60 push-ups, so read a short set as fatigue (the fallback has no push-ups).

**Warmup:** In the 10-min warmup: 3x5 warm-up sets. No jumps: tomorrow is the hard run [INFERENCE].

**Main:** 5 @ {{MROUND(0.75*TM_press_c3,5)}}, 3 @ {{MROUND(0.85*TM_press_c3,5)}}, then **PR set @ {{MROUND(0.95*TM_press_c3,5)}}: at least 1, target {{MIN(8,MAX(1,ROUNDUP(ROUND(30*(RM_press/MROUND(0.95*TM_press_c3,5)-1),1),0)))}} reps**. Rest 2 min, 3 before the PR set. Reaching the target ends the set; stop earlier with one rep left in the tank. Log load and reps; e1RM = w*r*0.0333 + w.

**Joker, only if the PR set was 3 or more clean reps and the bar moved fast, and the shoulders are not tired:** one single @ {{MROUND(1.00*TM_press_c3,5)}} after 3 min rest, before FSL. Never miss; otherwise skip it. No other Joker in the block.

**FSL:** 3x5 @ {{MROUND(0.75*TM_press_c3,5)}}. Rest 60-90 s.

**Minutes:** 18-20 of 40 with the Joker. Then skill (glassman, 8), then bare's superset (2 sets; no push-ups if the Joker was taken).

**Scaling:** Every rep clean, bar speed steady. Stop a set when a rep slows badly or form breaks; never miss. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Skill (pull-up ladder, 8 min) [glassman]
Purpose: largest sets of the block.
4 x {{FLOOR(0.65*PU,1)}} strict, rest 90 s. Last hard pulling week. RPE 6 or less; stop when a rep slows.
Scaling: one rep fewer per set, then one set fewer, then ring rows at the same reps.

### Accessory [bare]
**Purpose:** hold strength work while the press gets its PR set and possible Joker, the day after MI #3.
**Prescription:** close-hand push-up, feet on the box, vest `{{VPU_W10}}` lb, 2 x 6-8, RPE 8; then barbell row 2 x 6-8 @ `{{ROWH_W10}}`, RPE 8. Two row sets, not three: MI #3 is 2,000 m of rowing and 60 push-ups the day before.
**Minutes:** 10. Press 18-20 + skill 8 + 10 = 36-38.
**Scaling:** Joker taken or shoulders tired from Monday's 60 push-ups: skip the push-ups.

Signed: wendler, glassman, bare

## Wed 02-03 (HARD)
### Run (Bombolini) [hinshaw]
**Purpose:** speed that survives fatigue: a 500 between mile and 400 pace, then a 100 at 400 pace with no rest. The last hard running before the 10k taper except the W11 4x8.
**Where:** 400 m track or measured flat ground. Planned RPE 8.
- **Warmup, 17 min:** 1200 m easy jog, 4 min drills, 4 x (100 m stride, 100 m walk).
- **Main, about 20 min, 3 sets:** 500 in {{500*(Tmile/1609.34+T400/400)/2}} s, 200 m easy jog, 100 in {{T400/4}} s, no rest inside the set. 5 min walking or standing between sets.
- **Cooldown, 4 min:** 400 m easy jog.

Total 3.0 mi (1200 + 800 + 2400 + 400 m), about 41 min.
**Log:** each 500, each 100, each jog. The 100 is the test of the set: if it slips, the 500 was too fast.
**Scaling:** MI #3 and the squat PR set are 48 h back. Legs heavy: 2 sets. The two-rep rule counts any two reps, 500s or 100s, more than 3% slow. No make-up.
**Source:** Bombolini (BOXROX 2016), with paces set by his description; the 500 formula is the midpoint of mile and 400 pace [INFERENCE].

Signed: hinshaw

## Thu 02-04 (easy)
### Run [first]
**Purpose:** easy miles after Bombolini; legs saved for Friday's deadlift PR set.
**Prescription:** 3 mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 30-33.
**Scaling:** calves or hamstrings sore: 2 mi or the bike.

### Skill (practice, 8 min) [glassman]
Purpose: hold, after MI #3's push-ups.
Ring dips 3 x {{MAX(2,FLOOR(0.6*DIP,1))}}; HSPU 3 x {{MAX(1,FLOOR(0.6*HSPU,1))}}; L-sit 3 x {{MAX(5,FLOOR(0.7*LSIT,1))}} s. RPE 6 or less; stop when a rep slows.
Scaling: if a baseline is blank or 0, use feet-assisted ring dips x 5 for dips, pike push-ups x 5 for HSPU, tuck holds x 10 s for L-sit; same number of sets. Otherwise one rep fewer, then one set fewer. Pain: skip.

### Accessory [bare]
**Purpose:** trunk only, as W1.
**Prescription:** dead bug 2 x 8/side.
**Minutes:** 4. Run 3 mi about 30-33 + skill 8 + 4 + 5 + 5 = 52-55.
**Scaling:** skip if the L-sit work left the trunk tired.

Signed: first, glassman, bare

## Fri 02-05 (HARD)
### Lift: Deadlift [wendler]
**Purpose:** Deadlift 5/3/1 week and its only PR set. No Joker. Sat is the longest run (8.5 mi): drop FSL if the back is tired after the PR set.

**Warmup:** In the 10-min warmup: 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down).

**Main:** 5 @ {{MROUND(0.75*TM_dl_c3,5)}}, 3 @ {{MROUND(0.85*TM_dl_c3,5)}}, then **PR set @ {{MROUND(0.95*TM_dl_c3,5)}}: at least 1, target {{MIN(8,MAX(1,ROUNDUP(ROUND(30*(RM_dl/MROUND(0.95*TM_dl_c3,5)-1),1),0)))}} reps**. Rest 2 min, 3 before the PR set. Reaching the target ends the set; stop earlier with one rep left in the tank. Log load and reps; e1RM = w*r*0.0333 + w.

**FSL:** 3x5 @ {{MROUND(0.75*TM_dl_c3,5)}}. Rest 60-90 s.

**Minutes:** 17-19 of 40. Short metcon follows, no loaded hinge or squat (glassman).

**Scaling:** Every rep clean, bar speed steady. Stop a set when a rep slows badly or form breaks; never miss. If legs are heavy, follow the agreed cut order: accessories, then FSL; main sets last.

### Metcon (short; after deadlift PR set) [glassman]
Planned session RPE 7.
Purpose: upper-body and bike finish with no loaded hinge or squat before the long run.
For time, cap 8 min: 4 rounds of 0.2 mi bike, 6 ring dips (or 10 push-ups), 8 toes-to-bar.
Minutes 5–8. Scale: push-ups, hanging knee raises, 3 rounds. Score time.

Signed: wendler, glassman

## Sat 02-06 (easy)
### Run [first]
**Purpose:** the block's longest run, the day after the deadlift PR set.
**Prescription:** `{{MIN(8.5, 1.10*longest_30d)}}` mi easy, no faster than `{{1.18*P10k}}`.
**Minutes:** about 86-94.
**Scaling:** back or hamstrings tight from Friday: stop at 6.5 mi or use the bike. Week total 15.5 with MI #3's 1.0 mi, 14.5 without.

Signed: first
