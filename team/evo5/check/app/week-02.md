# App text, week 2 (production daedbfe, generated from plan/week-02.json)

## evo5-w02-mon 2026-12-07 | Squat + Fran | signed wendler, glassman
- why: "First squat of the block, so it uses the Week 1 percentages (65/75/85), not 70/80/90: start too light. 3 back-off sets so Fran gets its share. The Fran score follows squats: mark it not fresh."
- label: "Fran"
- tests: ["fran"]
- location: "home"

### Warm-up | coach - | warmup | 10 min | hard=False
- {"kind": "freeText", "text": "General warm-up, then 3x5 bar-to-moderate warm-up sets, then 12 box jumps (4x3, 20 in, step down)."}

### Back squat | coach wendler | strength | 17 min | hard=False
- {"kind": "percentSets", "lift": "back_squat", "trainingMax": 215, "sets": [{"pct": 0.65, "reps": 5, "amrap": false}, {"pct": 0.75, "reps": 5, "amrap": false}, {"pct": 0.85, "reps": 5, "amrap": false}]}
- {"kind": "percentSets", "lift": "back_squat", "trainingMax": 215, "sets": [{"pct": 0.65, "reps": 5, "amrap": false}, {"pct": 0.65, "reps": 5, "amrap": false}, {"pct": 0.65, "reps": 5, "amrap": false}]}
- MORE Scaling: Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; the training max then holds. If legs are heavy, follow the agreed cut order: accessories, then back-off sets; main sets last.
- MORE Rest: Main sets 2 min. Back-off sets 60-90 s.

### Fran | coach glassman | metcon | 10 min | hard=True
- {"kind": "forTime", "rounds": 1, "timeCapMinutes": 10, "movements": [{"movement": "thruster", "load": 95, "reps": 21}, {"movement": "pull_up", "reps": 21}, {"movement": "thruster", "load": 95, "reps": 15}, {"movement": "pull_up", "reps": 15}, {"movement": "thruster", "load": 95, "reps": 9}, {"movement": "pull_up", "reps": 9}]}
- notes: "Log the pull-up style · 95 lb is Rx"
- MORE How: Planned session RPE (whole day): 9 (test). 21-15-9 thrusters at 95 and pull-ups. 95 lb is Rx. Pull-ups any style; log strict, kipping or butterfly, and the time. Rx first; if round one of thrusters needs more than 2 breaks, finish at 80 lb and say scaled. Cap 10 min. Score time.
- MORE Purpose: First Fran number since 6:34 (Aug 2025).

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w02-tue 2026-12-08 | Press + Handstand push-up max | signed wendler, glassman, bare
- why: "Second wave of the press, with the HSPU baseline taken between main and back-off sets."
- label: "HSPU max"
- tests: ["max-hspu"]
- location: "home"

### Warm-up | coach - | warmup | 10 min | hard=False
- {"kind": "freeText", "text": "General warm-up, then 3x5 bar-to-moderate warm-up sets. No jumps: tomorrow is the hard run."}

### Shoulder press | coach wendler | strength | 25 min | hard=False
- {"kind": "percentSets", "lift": "shoulder_press", "trainingMax": 135, "sets": [{"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.8, "reps": 5, "amrap": false}, {"pct": 0.9, "reps": 5, "amrap": false}]}
- {"kind": "percentSets", "lift": "shoulder_press", "trainingMax": 135, "sets": [{"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.7, "reps": 5, "amrap": false}]}
- notes: "Main sets, then handstand push-up max, then back-off sets"
- MORE Scaling: Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; the training max then holds. If legs are heavy, follow the agreed cut order: accessories, then back-off sets; main sets last.
- MORE Rest: Main sets 2 min. Back-off sets 60-90 s.

### Handstand push-up max | coach glassman | skill | 8 min | hard=False
- {"kind": "maxReps", "movement": "hspu"}
- {"kind": "fixedSets", "movement": "pull_up", "sets": 3, "reps": 5}
- notes: "One strict handstand push-up set, then strict pull-ups"
- MORE Purpose: Hold the base while HSPU gets its baseline.
- MORE How: Short max-effort skill sets, the named exception to easy days. Label the day EASY. One attempt, stop when form breaks, no extra volume. One max strict HSPU set to a mat/ab-mat touch, full lockout, no kip. Record HSPU (0 if no strict rep; then pike push-ups stand in). Then 3 x 5 strict pull-ups. Ladder sets only: RPE 6 or less; stop when a rep slows.
- MORE Scaling: One rep fewer per set, then one set fewer, then ring rows at the same reps.

### Accessory | coach bare | strength | 12 min | hard=False
- {"kind": "freeText", "text": "Row at your last row weight, floor press at your last floor press weight, 8-10 reps, RPE 8. 12 min left: 3 rounds. 8 min: 2. Under 8: skip and log it."}
- MORE Purpose: Hold the Week 1 loads; HSPU baseline has priority.
- MORE Order today: Press main sets, HSPU baseline, press back-off sets 3x5, then this only if time remains.
- MORE Scaling: Pressing tired after HSPU: rows only.

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w02-wed 2026-12-09 | 8 x 200 | signed hinshaw
- why: "Introduce intervals. Learn a repeatable pace and an easy recovery, at low volume."
- location: "home"

### 8 x 200 | coach hinshaw | conditioning | 36 min | hard=True
- {"kind": "freeText", "text": "Warmup, 12 min: 800 m easy jog, 3 min leg swings, skips and ankle hops, then 3 x (100 m relaxed stride, 100 m walk). Strides no faster than the reps."}
- {"kind": "freeText", "text": "Main, about 18 min: 8 x 200 m, each 45.3 s (the mile time provisional, from November's fatigue factor). Recovery 200 m easy walk or jog between reps, 7 in all; breathing should settle before the next one starts."}
- {"kind": "freeText", "text": "Cooldown, 6 min: 400 m easy jog, then walk."}
- {"kind": "freeText", "text": "Total 3.0 mi (800 + 600 + 1600 + 1400 + 400 m), about 36 min."}
- MORE How: Plan RPE 6-7, whole session, for the log; pace governs the reps. Where: track or measured flat ground. An indoor track with another lap length is fine: keep the same pace. Treadmill: 9.9 mph, same distances. Log every rep and whether you could jog the recovery. Success is rep 8 on target and no slower than rep 1. Finishing with more to give is correct this week. If Week 1 Wed was dropped or run easy for illness: 6 reps. Any symptom this morning: no session; the reps are dropped.
- MORE Scaling: 6 reps, then 4; start at 6 if legs are sore from Monday's squat and Fran. If the target pace is out of reach, the two-rep rule applies: after two reps more than 3% slow, cool down and report it. Do not change the pace.

## evo5-w02-thu 2026-12-10 | Easy run + Ring dip and L-sit max | signed first, glassman, bare
- why: "Easy miles ahead of the ring-dip and L-sit tests, which follow it; keep it easy so they are honest."
- label: "Dip + L-sit max"
- tests: ["max-ring-dips", "max-l-sit"]
- location: "home"

### Easy run | coach first | conditioning | 28 min | hard=False
- {"kind": "freeText", "text": "2.5 mi easy, no faster than 10:04/mi."}
- MORE Scaling: Calves sore from the 8 x 200: slower, walk breaks.

### Ring dip and L-sit max | coach glassman | skill | 10 min | hard=False
- {"kind": "maxReps", "movement": "dip"}
- {"kind": "freeText", "text": "One max L-sit hold on the floor: log the seconds"}
- notes: "One attempt each, 3 min rest between"
- MORE Purpose: Baselines that size every later skill set.
- MORE How: Short max-effort skill sets, the named exception to easy days. Label the day EASY. One attempt, stop when form breaks, no extra volume. Max ring dips, one set. Max L-sit, one hold. Rest 3 min between. No more than one attempt each.
- MORE Scaling: Ring dips to box or low-ring feet-assisted dips (log which; log 0 if no strict dip); L-sit to tuck hold (log 0 if no straight-leg hold). Shoulder or wrist pain: skip and log it.

### Trunk | coach bare | strength | 4 min | hard=False
- {"kind": "freeText", "text": "Side plank 2 x 20-30 s/side."}
- MORE Purpose: Trunk only, as Week 1.
- MORE Scaling: Skip if the L-sit work left the trunk tired.

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w02-fri 2026-12-11 | Deadlift + Metcon | signed wendler, glassman
- why: "First full back-off dose on the hinge: the complementary volume earlier evolutions lacked."
- location: "home"

### Warm-up | coach - | warmup | 10 min | hard=False
- {"kind": "freeText", "text": "General warm-up, then 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down)."}

### Deadlift | coach wendler | strength | 22 min | hard=False
- {"kind": "percentSets", "lift": "deadlift", "trainingMax": 280, "sets": [{"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.8, "reps": 5, "amrap": false}, {"pct": 0.9, "reps": 5, "amrap": false}]}
- {"kind": "percentSets", "lift": "deadlift", "trainingMax": 280, "sets": [{"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.7, "reps": 5, "amrap": false}]}
- MORE Scaling: Every rep clean, bar speed steady. If a main-set rep slows or form breaks, stop the set, log it, and do not chase it; the training max then holds. If legs are heavy, follow the agreed cut order: accessories, then back-off sets; main sets last.
- MORE Rest: Main sets 2 min. Back-off sets 60-90 s.

### Metcon | coach glassman | metcon | 10 min | hard=True
- {"kind": "amrap", "minutes": 10, "movements": [{"movement": "push_up", "reps": 8}, {"movement": "sit_up", "reps": 12}, {"movement": "bike", "meters": 321.8688}]}
- notes: "Hand-release push-ups · ab-mat sit-ups"
- MORE How: Planned session RPE (whole day): 7. 10 min AMRAP: 8 hand-release push-ups, 12 ab-mat sit-ups, 0.2 mi bike. Pace so round 2 equals round 1 within 10 s; stop pushing if push-ups go to singles.
- MORE Purpose: Steady trunk and pressing capacity after deadlift.
- MORE Scaling: Incline push-ups, then fewer. Score rounds + reps. (Cap 10, ~70% of the later mid work.)

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w02-sat 2026-12-12 | Long run | signed first
- why: "Lengthen the long run by half a mile."
- location: "home"

### Long run | coach first | conditioning | 61 min | hard=False
- {"kind": "freeText", "text": "5.5 mi easy, no faster than 10:04/mi. Never more than 10% past your longest run of the last 30 days."}
- MORE Scaling: If the week's legs are heavy, stop at 4.5 mi.
