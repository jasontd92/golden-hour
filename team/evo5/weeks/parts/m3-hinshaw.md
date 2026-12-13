# hinshaw month 3 (Wed runs W10, W12; mile and 400 retests W13)

Scaling rule stands: cut reps, not pace. More than 1 s fast, slow down; more than 3% slow on two reps, stop. Pain or tightness: stop. Missed: dropped. Tmile is the measured mile; T400 is the W8 result if it was a clean run, else 70.

### W10 Wed | Run (Bombolini)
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

### W12 Wed | Run (4 x 200, Feb 17)
**Purpose:** keep the legs quick between the CFT and Saturday's 10k. Sharpening, not training.
**Where:** track or measured flat ground. Planned session RPE 4, label EASY (sharpening). If it is above 4, you were too fast.
- **Warmup, 11 min:** 800 m easy jog, 3 min drills, 2 x (100 m stride, 100 m walk).
- **Main, about 12 min:** 4 x 200 m in {{200*Tmile/1609.34}} s each, 200 m walk and about 2 min between.
- **Cooldown, 4 min:** 600 m easy jog.

Total 2.0 mi (800 + 400 + 800 + 600 + 600 m), about 27 min.
**Scaling:** legs heavy from Monday's CFT: 2 x 200. Any tightness: 2 mi easy. Never add reps.
Signed: hinshaw

### W13 Thu | Run (mile retest, Feb 25)
**Purpose:** repeat W4's mile fresh, to see how Tmile and the fatigue factor moved. The 400 on Saturday outranks it.
Wed 2/24: off or easy. **Planned RPE 9-10.**
**Where:** the W4 track, surface and shoes; note any difference in temperature or wind.
- **Warmup, 18 min:** as W4: 1200 m easy jog, 4 min drills, 4 x (100 m stride, 100 m walk), last two near opening-lap pace, 3 min walk.
- **Main:** 1 mile all-out. Opening 400 in {{400*Tmile/1609.34}} s from the W4 mile, at most 1 s faster; hold to 800, then race. Log each 400, and the time as `Tmile_re`; `Tmile` stays the W4 mile.
- **Cooldown, 4 min:** 200 m easy jog and walking.

Total 2.4 mi (1200 + 800 + 1609 + 200 m), about 28 min.
**Scaling:** none. Hamstring or calf tight, or the 10k still in the legs: skip it; no make-up. Easy 20 min instead.
Signed: hinshaw

### W13 Sat | Run (400 retest, Feb 27)
**Purpose:** the 400 in November's order, before Grace. This is the running test that has history.
**Where:** W8's track if possible; choose a venue with a barbell near enough for Grace 10-15 min later. If there is none, log the gap. Planned RPE 9 for the day.
- **Warmup, 20 min:** as W8: 1200 m easy jog, 4 min drills, 4 x (100 m stride, 100 m walk), last two near 400 speed, 3 min walk.
- **Main:** one 400 all-out. First 200 in {{T400/2}} s or up to 1 s faster, then hold. Record the 200 split, and the time as `T400_re`; `T400` stays the W8 value for today's target.
- **Between, 10-15 min:** 400 m walking and easy jogging. Then Glassman's Grace.
- **After Grace, 5 min:** 400 m easy jog or walk.

Total 2.0 mi (1200 + 800 + 400 + 400 + 400 m), about 35 min before Grace.
**Scaling:** none. If tight: skip the 400 and do Grace fresh; say so.
**Report:**
- 400 against 70 (November), the W8 time and 64.95 (best).
- Mile against W4's.
- FF_s at the retest: {{ln(Tmile_re/T400_re)/ln(1609.34/400)-1}}, against W4's, which paired the W4 mile with November's 400. FF_s is not a score: a lower number with a slower 400 is a loss of speed. Read both times first. If the mile or the 400 was skipped there is no retest FF_s: leave it blank, and report the one that was run. Do not substitute the W8 400.
- Grace followed the 400 as in November, so compare those two; W9's Grace was not fresh.
Signed: hinshaw
