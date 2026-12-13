# App text, week 10 (production daedbfe, generated from plan/week-10.json)

## evo5-w10-mon 2027-02-01 | Squat + Most Improved WOD #3 | signed wendler, glassman
- why: "Squat 5/3/1 week, main sets and PR set only. Most Improved WOD #3 takes the rest of the time. No Joker."
- label: "WOD #3"
- tests: ["most-improved-wod-3-cardio"]
- location: "rec"

### Warm-up | coach - | warmup | 10 min | hard=False
- {"kind": "freeText", "text": "General warm-up, then 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down)."}

### Back squat | coach wendler | strength | 14 min | hard=False
- {"kind": "percentSets", "lift": "back_squat", "trainingMax": 235, "sets": [{"pct": 0.75, "reps": 5, "amrap": false}, {"pct": 0.85, "reps": 3, "amrap": false}, {"pct": 0.95, "reps": 1, "amrap": true}]}
- notes: "Last set: 4 reps ends it"
- MORE Rec center: If it is not available and the fallback metcon is used, lift at home, same sets, still no back-off sets.
- MORE Scaling: Every rep clean, bar speed steady. Stop a set when a rep slows badly or form breaks; never miss. If legs are heavy, follow the agreed cut order: accessories, then back-off sets; main sets last.
- MORE Rest: Main sets 2 min, 3 min before the PR set.

### Most Improved WOD #3 | coach glassman | metcon | 24 min | hard=True
- {"kind": "forTime", "rounds": 4, "movements": [{"movement": "row", "meters": 500}, {"movement": "sit_up", "reps": 25}, {"movement": "run", "meters": 400}, {"movement": "push_up", "reps": 15}]}
- notes: "Ab-mat sit-ups · hand-release push-ups"
- MORE How: Planned session RPE 9 (test). 4 rounds for time: 500 m row, 25 ab-mat sit-ups, 400 m run, 15 hand-release push-ups. History 21:43 (2022), 21:45 (Nov 2026, rec center while traveling). Fallback (no rec center, or trigger): 20 min AMRAP: 0.3 mi bike, 15 ab-mat sit-ups, 8 DB hang power cleans (35s). Run condition: only if every run of Week 8-Week 9 was completed pain-free; otherwise use the fallback.
- MORE Purpose: Mixed work with running. Runs by feel, splits logged; 1.0 mi run total counts in weekly miles. Not fresh (after squat). If the fatigue rule fired in Week 9, this Monday uses the fallback. If it fired by Week 9 Wed, Week 9 Fri is also easy practice; if it fired on Week 9 Fri, Week 10 Fri is easy practice. Log the time.
- MORE Scaling: 3 rounds, then 300 m runs, then knee push-ups; log it as scaled.

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w10-tue 2027-02-02 | Press + Pull-ups | signed wendler, glassman, bare
- why: "Press 5/3/1 week. It follows Most Improved WOD #3's 60 push-ups, so read a short set as fatigue (the fallback has no push-ups)."
- location: "home"

### Warm-up | coach - | warmup | 10 min | hard=False
- {"kind": "freeText", "text": "General warm-up, then 3x5 warm-up sets. No jumps: tomorrow is the hard run."}

### Shoulder press | coach wendler | strength | 20 min | hard=False
- {"kind": "percentSets", "lift": "shoulder_press", "trainingMax": 145, "sets": [{"pct": 0.75, "reps": 5, "amrap": false}, {"pct": 0.85, "reps": 3, "amrap": false}, {"pct": 0.95, "reps": 1, "amrap": true}]}
- {"kind": "freeText", "text": "Joker, only if the PR set was 3 or more clean reps and the bar moved fast, and the shoulders are not tired: one single @ 145 after 3 min rest, before back-off sets. Never miss; otherwise skip it. No other Joker in the block."}
- {"kind": "percentSets", "lift": "shoulder_press", "trainingMax": 145, "sets": [{"pct": 0.75, "reps": 5, "amrap": false}, {"pct": 0.75, "reps": 5, "amrap": false}, {"pct": 0.75, "reps": 5, "amrap": false}]}
- notes: "Last set: 5 reps ends it"
- MORE Scaling: Every rep clean, bar speed steady. Stop a set when a rep slows badly or form breaks; never miss. If legs are heavy, follow the agreed cut order: accessories, then back-off sets; main sets last.
- MORE Rest: Main sets 2 min, 3 min before the PR set. Back-off sets 60-90 s.

### Pull-ups | coach glassman | skill | 8 min | hard=False
- {"kind": "fixedSets", "movement": "pull_up", "sets": 4, "reps": 8}
- {"kind": "freeText", "text": "Rest 90 s. Last hard pulling week. RPE 6 or less; stop when a rep slows."}
- MORE Purpose: Largest sets of the block.
- MORE Scaling: One rep fewer per set, then one set fewer, then ring rows at the same reps.

### Accessory | coach bare | strength | 10 min | hard=False
- {"kind": "freeText", "text": "Close-hand push-up, feet on the box, vest at your last vest weight, 2 x 6-8, RPE 8; then barbell row 2 x 6-8 @ your last row weight, RPE 8. Two row sets, not three: Most Improved WOD #3 is 2,000 m of rowing and 60 push-ups the day before."}
- MORE Purpose: Hold strength work while the press gets its PR set and possible Joker, the day after Most Improved WOD #3.
- MORE Scaling: Joker taken or shoulders tired from Monday's 60 push-ups: skip the push-ups.

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w10-wed 2027-02-03 | Bombolini | signed hinshaw
- why: "Speed that survives fatigue: a 500 between mile and 400 pace, then a 100 at 400 pace with no rest. The last hard running before the 10k taper except the Week 11 4x8."
- location: "home"

### Bombolini | coach hinshaw | conditioning | 41 min | hard=True
- {"kind": "freeText", "text": "Warmup, 17 min: 1200 m easy jog, 4 min drills, 4 x (100 m stride, 100 m walk)."}
- {"kind": "freeText", "text": "Main, about 20 min, 3 sets: 500 in 100.4 s, 200 m easy jog, 100 in 17.5 s, no rest inside the set. 5 min walking or standing between sets."}
- {"kind": "freeText", "text": "Cooldown, 4 min: 400 m easy jog."}
- {"kind": "freeText", "text": "Total 3.0 mi (1200 + 800 + 2400 + 400 m), about 41 min."}
- MORE Where: 400 m track or measured flat ground. Planned RPE 8.
- MORE Log: Each 500, each 100, each jog. The 100 is the test of the set: if it slips, the 500 was too fast.
- MORE Scaling: Most Improved WOD #3 and the squat PR set are 48 h back. Legs heavy: 2 sets. The two-rep rule counts any two reps, 500s or 100s, more than 3% slow. No make-up.

## evo5-w10-thu 2027-02-04 | Easy run + Skill practice | signed first, glassman, bare
- why: "Easy miles after Bombolini; legs saved for Friday's deadlift PR set."
- location: "home"

### Easy run | coach first | conditioning | 33 min | hard=False
- {"kind": "freeText", "text": "3 mi easy, no faster than 10:04/mi."}
- MORE Scaling: Calves or hamstrings sore: 2 mi or the bike.

### Skill practice | coach glassman | skill | 8 min | hard=False
- {"kind": "freeText", "text": "Ring dips 3 x 60% of your ring dip max, at least 2; HSPU 3 x 60% of your handstand push-up max, at least 1; L-sit 3 x 70% of your L-sit max, at least 5 s. RPE 6 or less; stop when a rep slows."}
- MORE Purpose: Hold, after Most Improved WOD #3's push-ups.
- MORE Scaling: If a baseline is blank or 0, use feet-assisted ring dips x 5 for dips, pike push-ups x 5 for HSPU, tuck holds x 10 s for L-sit; same number of sets. Otherwise one rep fewer, then one set fewer. Pain: skip.

### Trunk | coach bare | strength | 4 min | hard=False
- {"kind": "freeText", "text": "Dead bug 2 x 8/side."}
- MORE Purpose: Trunk only, as Week 1.
- MORE Scaling: Skip if the L-sit work left the trunk tired.

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w10-fri 2027-02-05 | Deadlift + Metcon | signed wendler, glassman
- why: "Deadlift 5/3/1 week and its only PR set. No Joker. Sat is the longest run (8.5 mi): drop back-off sets if the back is tired after the PR set."
- location: "home"

### Warm-up | coach - | warmup | 10 min | hard=False
- {"kind": "freeText", "text": "General warm-up, then 3x5 warm-up sets, then 12 box jumps (4x3, 20 in, step down)."}

### Deadlift | coach wendler | strength | 19 min | hard=False
- {"kind": "percentSets", "lift": "deadlift", "trainingMax": 300, "sets": [{"pct": 0.75, "reps": 5, "amrap": false}, {"pct": 0.85, "reps": 3, "amrap": false}, {"pct": 0.95, "reps": 1, "amrap": true}]}
- {"kind": "percentSets", "lift": "deadlift", "trainingMax": 300, "sets": [{"pct": 0.75, "reps": 5, "amrap": false}, {"pct": 0.75, "reps": 5, "amrap": false}, {"pct": 0.75, "reps": 5, "amrap": false}]}
- notes: "Last set: 6 reps ends it"
- MORE Scaling: Every rep clean, bar speed steady. Stop a set when a rep slows badly or form breaks; never miss. If legs are heavy, follow the agreed cut order: accessories, then back-off sets; main sets last.
- MORE Rest: Main sets 2 min, 3 min before the PR set. Back-off sets 60-90 s.

### Metcon | coach glassman | metcon | 8 min | hard=True
- {"kind": "forTime", "rounds": 4, "timeCapMinutes": 8, "movements": [{"movement": "bike", "meters": 321.8688}, {"movement": "dip", "reps": 6}, {"movement": "toes_to_bar", "reps": 8}]}
- notes: "Ring dips, or 10 push-ups"
- MORE How: Planned session RPE 7. For time, cap 8 min: 4 rounds of 0.2 mi bike, 6 ring dips (or 10 push-ups), 8 toes-to-bar. Minutes 5–8.
- MORE Purpose: Upper-body and bike finish with no loaded hinge or squat before the long run.
- MORE Scaling: Push-ups, hanging knee raises, 3 rounds. Score time.

### Cool-down | coach - | cooldown | 5 min | hard=False
- {"kind": "freeText", "text": "Easy walk · stretch"}

## evo5-w10-sat 2027-02-06 | Long run | signed first
- why: "The block's longest run, the day after the deadlift PR set."
- location: "home"

### Long run | coach first | conditioning | 94 min | hard=False
- {"kind": "freeText", "text": "8.5 mi easy, no faster than 10:04/mi. Never more than 10% past your longest run of the last 30 days."}
- MORE Scaling: Back or hamstrings tight from Friday: stop at 6.5 mi or use the bike. Week total 15.5 with Most Improved WOD #3's 1.0 mi, 14.5 without.
