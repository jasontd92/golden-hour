# Shape: wendler (barbell strength)

(§) = profile.

## Dates
- **Start Mon 2026-12-07; 13 weeks, ending Sat 2027-03-06.** Unwritten today; this week stays easy.
- Wks 1-3 Leader 1 | 4-6 Leader 2 | **7 TM test** (Jan 18) | 8-10 Anchor | **11 deload** (Feb 15) | **12-13 retests.** (§5) [SECONDARY]
- **CFT Mon Feb 22**, after the deload and Sunday off. The bike and 10k followed the Total last time: no bike before Thu, no 10k before Sat Feb 27 [INFERENCE]. If the runners want the 10k first, 3 clear days before the CFT.

## Week: three lifts, one per session
| Day | Lift | Rest of day |
|---|---|---|
| Mon | Squat | Hard metcon after |
| Tue | - | Quality run |
| Wed | Press | Easy only; pull-up/L-sit skill |
| Thu | Deadlift | Hard conditioning after, if any |
| Fri | - | Easy or gymnastics; runners/glassman decide |
| Sat | - | Long run |

Hard conditioning goes on lower days, easy on upper days, none the day before lower lifting (§4.6). Read literally, "never" bars easy work on Wed; I read it as nothing hard [INFERENCE].

**Time:** 10-15 box jumps and bar warm-ups fit in the 10-min warmup. Leader lift needs about 20-22 min, Anchor about 18 [INFERENCE]; the old 12-15 only holds main sets. Mon/Thu conditioning gets 15-18.

## Scheme (% of current TM)
- **Leader:** 5's PRO, no AMRAP: 65/75/85, 70/80/90, 75/85/95, all x5. Then FSL 5x5 at set-one %. **Week 1 FSL is 3x5** to ease in [INFERENCE].
- **Week 7:** 70x5, 80x5, 90x5, 100% TM for reps, stop at 5. No FSL, no Jokers, half assistance.
- **Anchor:** 5/3/1. Wk 8 minimum reps only; PR sets wks 9 and 10 (push the 3s and 5/3/1 weeks, §4.5), one rep left in the tank. FSL 3x5. One Joker single, wk 10 only, if the PR set was 3+ clean reps. Never miss.
- **Week 11:** 40/50/60 x5 only.
- Wks 12-13: CFT, no other strength work.
- **BBB rejected:** recovery cost beside running.
- **Assistance:** push, pull, single-leg/core; 25-50 reps each (Leader), 50-100 (Anchor). Reps inside metcons count. Same menu for wks 1-6; a change is allowed at Anchor only. Strict pull-ups are pull; progression is glassman's (§8). HSPU, ring-dip and L-sit baselines: wks 1-2, as assistance. No bench 5/3/1.

## Variables
```
RM_squat=255; RM_press=160; RM_dl=335
TM_x_c1 = FLOOR(0.85*RM_x, 5)
TM_x_c2 = TM_x_c1 + inc      (inc: squat 10, dl 10, press 5)
TM_x_c3 = IF(reps7_x>=3, TM_x_c2+inc, FLOOR(0.9*TM_x_c2, 5))
load = MROUND(pct*TM_x_cN, 5)
e1RM = w*r*0.0333 + w
```
Week 7 tests TM_c2. inc applies only if every rep was clean; otherwise hold TM. Check: c1 = 215/135/280. The increments are normal progression; "no TM raise" in the ruling bars recalculating for "juice left." CFT: attempt 1 = TM_c3, 2 = RM, 3 by feel within about 5%. Metcon loads belong to glassman.

## Disputes
- **TM 85 vs 90: 85.** At 90%, two increments put Anchor squat TM at 245 (96% of tested); at 85%, 235 (92%). Running is rising (§4.7), and Evo 3's press TM ran near its max and stalled.
- **Lifting days/accessories (bare): three throughout.** Cut order as running rises: lower-body assistance, FSL to 3x5, FSL off. Main sets last. If legs drag for two weeks, lower that TM 10%.
- **Three vs four runs:** either; the fourth must be easy. Polarized/pyramidal, 80/20, no-easy-runs, interval volume, endurance loss: profile silent (§8).
- **Variance vs progression:** lifts and assistance fixed, metcons free. No second heavy squat/pull slot within 48 h of mine. Diane replaces Thu FSL, wk 6.
- **In-block tests:** keep TM test wk 7. Drop the 10k. Drop fresh Grace: he says 6:17 stands. Nothing hard on Wed. Mile: Tue or Sat.

## Must settle
- **glassman:** Mon/Thu metcon length and loads; barbell overlap; assistance credit; Diane/Fran days.
- **hinshaw/first:** Tue quality, whether a second lands on Thu (lift first, or run first with FSL 3x5); cutbacks on wks 7 and 11.
- **bare:** cut order.
- **seiler:** Mon+Tue hard back-to-back; hard-day count.
