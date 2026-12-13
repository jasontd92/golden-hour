# App text, week 7 (production daedbfe, generated from plan/week-07.json)

## evo5-w07-mon 2027-01-11 | Squat + Long metcon | signed wendler, glassman
- why: "Training max test: check that the training max is honest before the Anchor."
- label: "Max-rep set"
- location: "home"

### Warm-up | coach - | warmup | 10 min | hard=False
- {"kind": "freeText", "text": "General warm-up, then 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down)."}

### Back squat | coach wendler | strength | 14 min | hard=False
- {"kind": "percentSets", "lift": "back_squat", "trainingMax": 225, "sets": [{"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.8, "reps": 5, "amrap": false}, {"pct": 0.9, "reps": 5, "amrap": false}, {"pct": 1, "reps": 5, "amrap": true}]}
- notes: "Last set: stop at 5 clean reps; 3 is a pass"
- MORE Read it: 3 or more clean reps is a pass; 5 is the target and the end of the set. Under 3 is a fail. Say so in the log if any Leader 2 rep was missed or ugly.
- MORE Scaling: Stop at the first rep that slows badly or loses form; it does not count. No missed reps, and use safeties on squat and press. If a ramp set (70, 80, 90) is not clean, skip the 100% set and log it as 0. If the test session is skipped, the training max holds for that lift.
- MORE Rest: Main sets 2 min, 3 min before the last set.

### Long metcon | coach glassman | metcon | 20 min | hard=True
- {"kind": "amrap", "minutes": 20, "movements": [{"movement": "bike", "meters": 482.8032}, {"movement": "sit_up", "reps": 12}, {"movement": "power_clean", "load": 35, "reps": 8}]}
- notes: "Ab-mat sit-ups · dumbbell hang power cleans, 35 lb each"
- MORE How: Planned session RPE 7, not max. 20 min AMRAP: 0.3 mi bike, 12 ab-mat sit-ups, 8 DB hang power cleans (35s). Even rounds; first and last within 15 s. Not a max: tempo is Wed.
- MORE Purpose: Steady time-priority triplet, no pressing or pulling before Tue's press test and ladder.
- MORE Scaling: DB 25s, 16 min, then 8 sit-ups. Score rounds + reps.

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w07-tue 2027-01-12 | Press + Pull-ups | signed wendler, glassman, bare, first
- why: "Training max test on the press. Presses should be fresh: no hard pressing on Mon."
- label: "Max-rep set"
- location: "home"

### Warm-up | coach - | warmup | 10 min | hard=False
- {"kind": "freeText", "text": "General warm-up, then 3x5 warm-up sets. No jumps: tomorrow is the hard run."}

### Shoulder press | coach wendler | strength | 14 min | hard=False
- {"kind": "percentSets", "lift": "shoulder_press", "trainingMax": 140, "sets": [{"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.8, "reps": 5, "amrap": false}, {"pct": 0.9, "reps": 5, "amrap": false}, {"pct": 1, "reps": 5, "amrap": true}]}
- notes: "Last set: stop at 5 clean reps; 3 is a pass"
- MORE Read it: 3 or more clean reps is a pass; 5 is the target and the end of the set. Under 3 is a fail. Say so in the log if any Leader 2 rep was missed or ugly.
- MORE Scaling: Stop at the first rep that slows badly or loses form; it does not count. No missed reps, and use safeties on squat and press. If a ramp set (70, 80, 90) is not clean, skip the 100% set and log it as 0. If the test session is skipped, the training max holds for that lift.
- MORE Rest: Main sets 2 min, 3 min before the last set.

### Pull-ups | coach glassman | skill | 8 min | hard=False
- {"kind": "fixedSets", "movement": "pull_up", "sets": 4, "reps": 7}
- {"kind": "freeText", "text": "Rest 75 s. Easy run last. RPE 6 or less; stop when a rep slows."}
- MORE Purpose: Larger sets, fewer of them, in the training max-test week.
- MORE Scaling: One rep fewer per set, then one set fewer, then ring rows at the same reps.

### Easy run | coach first | conditioning | 17 min | hard=False
- {"kind": "freeText", "text": "1.5 mi easy, no faster than 10:04/mi, after press and skill."}
- MORE Purpose: A fourth, easy exposure between two hard days; only if every run in Week 5-Week 6 was completed pain-free and no easy run exceeded RPE 4.
- MORE Scaling: Skip it if any condition fails or if legs are heavy from Monday's training max test. Dropped, not moved. Week total then is 13.5.

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w07-wed 2027-01-13 | 2.5 mi tempo | signed first
- why: "Week 3's tempo a half mile longer, continuous at 10k pace. Wednesday's only hard session, in place of 3 x 8 min."
- location: "home"

### 2.5 mi tempo | coach first | conditioning | 36 min | hard=True
- {"kind": "freeText", "text": "Total 3.5 mi."}
- {"kind": "freeText", "text": "Short warmup: 0.5 mi easy, then 3 x 20 s relaxed pick-ups."}
- {"kind": "freeText", "text": "Main: 2.5 mi continuous at 8:32/mi, the fast limit; RPE 6-7, band 8:32/mi to 8:53/mi. Above RPE 7, slow down, past the band if needed. Same course as Week 3 if possible."}
- {"kind": "freeText", "text": "Short cooldown: 0.5 mi easy."}
- MORE How: Plan RPE 7, whole session.
- MORE Scaling: If RPE 7 is slower than 8:53/mi in mile 1, stay at RPE 6-7 and ignore pace. Heavy legs from Monday's training max test: 2 mi. Pain: stop.
- MORE Log: Each split, RPE, label HARD. Compare RPE at the same pace with Week 3; it changes no pace.

## evo5-w07-thu 2027-01-14 | Easy run + Skill practice | signed first, glassman, bare
- why: "Easy miles after the tempo."
- location: "home"

### Easy run | coach first | conditioning | 28 min | hard=False
- {"kind": "freeText", "text": "2.5 mi easy, no faster than 10:04/mi."}
- MORE Scaling: Legs heavy: 1.5 mi or the bike.

### Skill practice | coach glassman | skill | 8 min | hard=False
- {"kind": "freeText", "text": "Ring dips 3 x 60% of your ring dip max, at least 2; HSPU 3 x 60% of your handstand push-up max, at least 1; L-sit 3 x 65% of your L-sit max, at least 5 s. RPE 6 or less; stop when a rep slows."}
- MORE Purpose: Longer sets before the recovery week.
- MORE Scaling: If a baseline is blank or 0, use feet-assisted ring dips x 5 for dips, pike push-ups x 5 for HSPU, tuck holds x 10 s for L-sit; same number of sets. Otherwise one rep fewer, then one set fewer. Pain: skip.

### Trunk | coach bare | strength | 2 min | hard=False
- {"kind": "freeText", "text": "Side plank 1 x 30 s/side."}
- MORE Purpose: Trunk only, as Week 1.
- MORE Scaling: Skip if the L-sit work left the trunk tired.

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w07-fri 2027-01-15 | Deadlift + Metcon | signed wendler, glassman
- why: "Training max test on the deadlift, two days after the tempo."
- label: "Max-rep set"
- location: "home"

### Warm-up | coach - | warmup | 10 min | hard=False
- {"kind": "freeText", "text": "General warm-up, then 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down)."}

### Deadlift | coach wendler | strength | 14 min | hard=False
- {"kind": "percentSets", "lift": "deadlift", "trainingMax": 290, "sets": [{"pct": 0.7, "reps": 5, "amrap": false}, {"pct": 0.8, "reps": 5, "amrap": false}, {"pct": 0.9, "reps": 5, "amrap": false}, {"pct": 1, "reps": 5, "amrap": true}]}
- notes: "Last set: stop at 5 clean reps; 3 is a pass"
- MORE Read it: 3 or more clean reps is a pass; 5 is the target and the end of the set. Under 3 is a fail. Say so in the log if any Leader 2 rep was missed or ugly.
- MORE Scaling: Stop at the first rep that slows badly or loses form; it does not count. No missed reps, and use safeties on squat and press. If a ramp set (70, 80, 90) is not clean, skip the 100% set and log it as 0. If the test session is skipped, the training max holds for that lift.
- MORE Rest: Main sets 2 min, 3 min before the last set.

### Metcon | coach glassman | metcon | 8 min | hard=True
- {"kind": "forTime", "rounds": 3, "timeCapMinutes": 8, "movements": [{"movement": "burpee", "reps": 8}, {"movement": "push_press", "load": 35, "reps": 8}, {"movement": "bike", "meters": 241.4016}]}
- notes: "Dumbbells 35 lb each"
- MORE How: Planned session RPE 6. For time, cap 8 min: 3 rounds of 8 burpees, 8 DB push press (35s), 0.15 mi bike. Minutes 5–7.
- MORE Purpose: Light breathing, no hinge, no squat.
- MORE Scaling: Step burpees, DB 25s. Score time.

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w07-sat 2027-01-16 | Long run | signed first
- why: "The longest run so far."
- location: "home"

### Long run | coach first | conditioning | 83 min | hard=False
- {"kind": "freeText", "text": "7.5 mi easy, no faster than 10:04/mi. Never more than 10% past your longest run of the last 30 days."}
- MORE Scaling: Friday's deadlift training max test left the back or hamstrings tight: stop at 5.5 mi or use the bike.
