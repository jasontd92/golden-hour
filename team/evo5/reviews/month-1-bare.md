# Month 1 review: bare

§ = my profile. Two OBJECT; everything else APPROVE.

| Day | Verdict | Note |
|---|---|---|
| W1 Mon squat, C&J, metcon | APPROVE | 28 of 40 min at most |
| W1 Tue press, skill, accessory | APPROVE | 35 min |
| W1 Wed run | APPROVE | 48 h after squat, 48 h before deadlift |
| W1 Thu run, skill, accessory | APPROVE | |
| W1 Fri deadlift, metcon | APPROVE | Push press is 72 h after Tue's press and bench; 24 reps, RPE 6. No hinge or squat (§4.9) |
| W1 Sat run | APPROVE | |
| W2 Mon squat, Fran | APPROVE | Legs: top set 90% TM, FSL 3x5, 45 thrusters. Acceptable: 48 h to a 1 mi-total-speed Wed that drops to 6 reps if sore |
| W2 Tue press, HSPU, accessory | APPROVE | 22 + 0-12 of 40; row and pull-ups follow Fran's 45 pull-ups, so mine is droppable |
| W2 Wed run | APPROVE | |
| W2 Thu run, tests, accessory | APPROVE | 58 of 60 |
| W2 Fri deadlift, metcon | APPROVE | 32 of 40 |
| W2 Sat run | APPROVE | |
| W3 Mon squat | APPROVE | Top set 95% TM |
| W3 Mon metcon | **OBJECT 1** | pull volume |
| W3 Tue press, skill, accessory | APPROVE if OBJECT 1 is met | 40 of 40; mine drops to 2 rounds |
| W3 Wed tempo | APPROVE | 1.5 mi if legs are heavy from Mon |
| W3 Thu run, skill, accessory | APPROVE | 58 of 60 |
| W3 Fri deadlift | APPROVE | FSL 3x5 agreed |
| W3 Sat run | **OBJECT 2** | no shortening rule |
| W4 Mon squat, metcon | APPROVE | Leg-light before the mile |
| W4 Tue press, skill, accessory | APPROVE | 31 min, rows RPE 7 |
| W4 Wed mile | APPROVE | |
| W4 Thu run, skill, accessory | APPROVE | |
| W4 Fri deadlift | APPROVE | |
| W4 Sat run | APPROVE | |
| rules-month-1.md (all authors) | APPROVE | One fix of my own, below |
| Every-session text | APPROVE | |

**OBJECT 1, W3 Mon metcon (glassman).** 5 strict pull-ups a round is about 40 in 20 min [INFERENCE: 8 rounds at about 2:30], against a max of 13. Tue adds 5 x 6 and my rows at RPE 8: about 70 strict pull-ups in two days, up from 25 in W1 Tue plus 15 Fri. "Progression is intentional"; "fatigue alone is not progress" (§3, BPN voice); §4.10. Tue's ladder would not stay at RPE 4.
Replacement: `{{FLOOR(0.3*PU,1)}}` strict pull-ups in the metcon; Tue ladder unchanged. If refused, Tue's ladder is 3 x `{{FLOOR(0.4*PU,1)}}` and I drop to 2 rounds.

**OBJECT 2, W3 Sat run (first).** Month's longest run follows the month's heaviest deadlift (5 at 95% TM) by a day, and W3 Sat lacks the shortening rule W1 and W2 have (W4 lacks it too, but its deadlift is light) (§4.9, §4.10).
Replacement: add to Scaling "If Fri's deadlift left the back or hamstrings tight, stop at 4.5 mi or use the bike."

**Own fix:** BENCH_W1 rule was undefined when 80s fail and 45s give 20 or fewer. Now: 80s under 8 clean reps, use the barbell. m1-bare.md is changed; rules-month-1.md needs reassembly.

**Cross-week:** lower-body load peaks W3 Mon to Fri (top sets 95%, 20 min metcon, tempo, deadlift) and drops in W4 for running and lifting together. I accept it: Thu single-leg is the first cut.
