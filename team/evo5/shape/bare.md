# Shape: Bare

§ = my profile. Nutrition excluded.

## Start, length, retest
- **Week 1: Mon Dec 7.** My gate reasons for waiting (mileage, tightness) are answered; what remains is that month 1 must be locked first. This week: usual easy maintenance. An earlier start is fine if it locks sooner.
- **13 weeks.** W1–3 build, W4 reduced; W5–7 build, W8 reduced; W9–11 build; W12 taper; retests Thu Feb 25 to Sat Mar 6 (10 days).
- I have no fixed deload rule (§6). [INFERENCE] Drop lifting and running together.

## Weekly structure: 3 lifts, 3 runs (§4.1, §4.2)
| Day | Main | Remaining time |
|---|---|---|
| Mon | Squat | Metcon <10 min, or single-leg work |
| Tue | Easy run | Gymnastics skill |
| Wed | Press | Upper hypertrophy + upper-biased metcon (longer alternate weeks) |
| Thu | Quality run | Durability only |
| Fri | Deadlift | Hinge/pull hypertrophy; no leg-heavy metcon |
| Sat | Long run, easy | Nothing |

Why: quads early, hinge near the long run, hard runs away from heavy lower lifting (§4.9). Squat is 72 h before quality; deadlift a day after. If Saturday carries quality, Friday accessories halve. The Monday metcon must not leave Tuesday's run hard (§4.4). Optional 4th aerobic: bike; a 4th run only once `RunWk` ≥ 15.

After warmup, lift, transition and cooldown, 25 min remain. Metcon days get 10–12 min of accessories; non-metcon lift days get 22–25.

## Accessories
- Dose: 6–8 direct hard sets per muscle weekly, 10–12 by W9 only if runs and lifts hold. (§5's 10–20 is an unverified snippet; I take the floor.) [INFERENCE] Metcon pressing, pulling and squatting count half.
- Every lift day: one compound supporting the main lift first (§4.6): paused/front squat, RDL, close-grip or DB bench, barbell row. Past assistance was mostly chest and arms. Then 1–2 supersets, 8–12 reps; core 15–20.
- Load: heaviest clean weight, RPE 8; last set may reach 9 (no RIR rule in my sources, §5). Top of range on all sets: add 5–10 lb. The 45 to 80 lb dumbbell gap blocks normal jumps: progress by reps, tempo or rest, or use the barbell.
- Change one lever per month: month 1 10–12 reps, month 2 8–10, month 3 6–8 on the compound, isolations 10–15. Variants rotate monthly, not weekly (§3, §7).
- Durability, 2 x 8 min: straight- and bent-knee calf raises, tibialis raises, step-downs, side plank. [INFERENCE, supports rising mileage]

## Recovery rules (§4.10)
- Poor sleep or heavy legs: drop accessories first, then metcon intensity, then swap the easy run for the bike. Protect lift and long run.
- Easy-run RPE above 4 on two consecutive runs: accessory sets −30% next week [INFERENCE].
- Sets rise only at W5 and W9, when the long run isn't lengthening [INFERENCE from §4.1].

## Variables
- `1RM_squat=255, 1RM_press=160, 1RM_dl=335`; `TM_x = k*1RM_x` (Wendler sets k)
- `RunBase=8` mi/wk, midpoint of 5–10 [INFERENCE]; `RunWk[1]=RunBase`; build: `1.10*min(RunWk, actual)[last build]`; reduced: `0.80*RunWk[last build]` (§4.5). About 17 mi by W11.
- `LongMax = 1.10*longest30d` (start 7; FIRST's condition)
- `AccLoad_x = W1 logged RPE-8 load`, then rep-range progression. Bench, row, RDL, dips have no current data: W1 logs them; do not use the undated 275 bench.
- Log sRPE, easy-run HR/pace; bodyweight (195) monthly, record only, no target.

## Disputes
- **TM:** 85%. [INFERENCE] Mileage is rising; squat's "juice left" shows in AMRAPs. My sources use RPE, not TMs (§8).
- **Accessory volume:** as above; cut before lifts or runs are.
- **Three vs four runs, 80/20:** three to start; easy stays easy (§4.4). I oppose FIRST's version if it removes easy runs.
- **Variance vs progression:** vary metcons; keep lifts and accessories progressive for 4 weeks.
- **Tests:** accept 6:17 Grace and the 10k; drop the W3 Grace and W5 10k. Keep skill baselines W1–2, mile W4, TM test W7. No Fran or Diane within 48 h of quality runs or heavy lower lifts.

## To settle
- Wendler: TM, supplemental sets vs my compound, deload weeks.
- Hinshaw/Seiler/FIRST: Thursday, Saturday, run count, ramp.
- Glassman: Mon/Wed metcons, Friday's none, Tuesday skill.
