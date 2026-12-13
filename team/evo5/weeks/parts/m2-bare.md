# Month 2 | bare: Tuesday accessory, Thursday trunk (W5-W8)

Month 1 rules stand (loads, ROW rule, one barbell, Thu rule, cut order). Changes:
- **Tue order:** W5, W6, W8: press (wendler), G skill (glassman), superset. W7: press TM test, skill, easy run (first) last; superset only if the run is dropped.
- **Sets stay at 3 in W5-6.** agree-lifting.md allows 4 if easy runs stayed easy, but press with FSL 5x5 (20) + skill (8) + 12 min already fills the 40. No fourth set.
- **Thu order:** easy run (first 10 min is the warmup), skill, then mine.
- **Menu change, W8 (once):** Tue DB floor press becomes a close-hand push-up in the vest, feet on the 20 in box; the row stays barbell. Both 6-8 reps, RPE 8 (reps and weight as levers, §4.3). Hands just inside the shoulders, elbows close, chest to the floor. Push-ups all sets, then row all sets, rest 60-90 s. Thu side plank becomes dead bug.
- `VPU_W8` = vest lb used in W8 at RPE 7, 0 if none. From W9: `VPU_Wn = IF(every set reached 8 at RPE 8 or less, IF(VPU_W(n-1)=0,20,MIN(40,VPU_W(n-1)+5)), VPU_W(n-1))`, to the nearest vest setting. At 40, add a 3 s lowering, then a 1 s pause at the bottom. Feet on the floor instead of the box: log it and keep it. `ROWH_W8` = row load at 6-8 reps and RPE 7; same rule. One-arm rows and return sessions do not count. **W8 Tue missed:** the first of W9 or W10 done sets them: 2 sets each at RPE 7, 6-8 reps, and those loads stand as that week's `VPU_Wn` and `ROWH_Wn`. Push-up and row separately; if one has no load logged by W11, skip it on W11 Tue.

### W5 Tue | Accessory
**Purpose:** build on W3 after the W4 cutback.
**Prescription:** 3 rounds: floor press `{{FP_W5}}` x 8-10 (dumbbells: 3 s lowering once every set has reached 10); barbell row `{{ROW_W5}}` x 8-10. Rest 60-75 s. RPE 8. `ROW_W5` and `FP_W5` follow the W3 result; W4 does not count.
**Minutes:** 12; 2 rounds if press runs past 20.
**Log:** bodyweight, record only (athlete's own target, no advice).
**Scaling:** one-arm DB row, free hand on the box, if the back is tired. 2 rounds if Mon's ring dips left the triceps or shoulders tired. Skied today or yesterday: 2 rounds at RPE 7, or skip.

### W5 Thu | Accessory
**Purpose:** trunk only, as W1.
**Prescription:** side plank 2 x 30 s/side.
**Minutes:** 4.
**Scaling:** skip freely (12/31, or a ski day).

### W6 Tue | Accessory
**Purpose:** top of the Leader dose.
**Prescription:** as W5, row `{{ROW_W6}}`, floor press `{{FP_W6}}`. Dumbbells add a 1 s pause with the upper arms on the floor if W5 reached 10 on every set with the 3 s lowering.
**Minutes:** 12; 2 rounds if press runs past 20.
**Scaling:** 2 rounds if Mon or the pull-up ladder left the elbows or grip tired.

### W6 Thu | Accessory
**Purpose:** trunk only, as W1.
**Prescription:** side plank 2 x 30 s/side.
**Minutes:** 4.
**Scaling:** skip if the L-sit work left the trunk tired.

### W7 Tue | Accessory
**Purpose:** half assistance in the TM-test week; the run has first claim on time.
**Prescription:** expect to skip it: with the 1.5 mi run the hour is full (59 min). If first's run is dropped: 2 rounds: floor press `{{FP_W6}}` x 8, barbell row `{{ROW_W6}}` x 8. RPE 7, no load increase. Otherwise skip; no make-up.
**Minutes:** 0-8.
**Scaling:** skip if the press test left the shoulders or elbows tired.

### W7 Thu | Accessory
**Purpose:** trunk only, as W1.
**Prescription:** side plank 1 x 30 s/side.
**Minutes:** 2.
**Scaling:** skip if the L-sit work left the trunk tired.

### W8 Tue | Accessory
**Purpose:** learn the new menu in a reduced week; set VPU_W8 and ROWH_W8.
**Prescription:** close-hand push-up, feet on the box, 2 x 6-8, then barbell row 2 x 6-8. Build up in one or two light sets, work sets at RPE 7, one or two reps short of W9's effort. Log load, reps, RPE.
**Minutes:** 10.
**Scaling:** shoulders or wrists complain in the close position: hands wider. Under 6 reps with no vest: feet on the floor. Back tired: one-arm DB row, free hand on the box.

### W8 Thu | Accessory
**Purpose:** trunk only, as W1.
**Prescription:** dead bug 1 x 8/side.
**Minutes:** 2.
**Scaling:** skip if the 3.5 mi run takes over 39 min.

## Signed
Tue W5-8: bare, wendler, first (W7 run); glassman pending. Thu W5-8: bare, first; glassman pending.
