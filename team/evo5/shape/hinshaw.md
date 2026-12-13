# Hinshaw: shape input

## Dates
- **Week 1: Mon 2026-12-07** (gate vote; no source rule, [INFERENCE]). Easy running this week. Dec 25 and Jan 1 are Fridays.
- **13 weeks:** W1–12 training, W13 retest (Mar 1–6, 2027). The battery may start in W12 if needed.
- Lighter running in W4, W8, W12. My sources give no deload or mileage rule (§8); I defer to others.
- Phases [INFERENCE from PROJECT PB, §6]: W1–2 introduce intervals; W3–4 add RPE, then mile; W5–11 individualized.

## Week structure (my domain)
| Day | Running |
|---|---|
| Tue | **Speed/interval session (mine)** |
| Thu | **Gear session, rotating: lactate-threshold intervals, aerobic-threshold (Hop Scotch family), mixed work with running (with Glassman)** |
| Sat | Long easy run (not mine: Seiler/Bare/FIRST) |

- Two workouts a week is my norm (§5). Do not add a third hard run. Hard metcons with meaningful running replace Thursday; they are not extra.
- At 5–10 mi/wk now, start with Tue, Thu, Sat. A fourth, easy run from about W5 only if those are absorbed.
- **Tuesday rotation:** speed endurance (reps under 60 s, full recovery, very low volume); VO2max (shorter, faster, more rest); descending ladder (Froning type, rest shrinks with rep); Bombolini type from W6.
- Fast volume starts at about 1.6 km per session and reaches about 3–4 km by W11, below Froning's 4.5 km [INFERENCE]. 100s at 97–98% (§5) wait until W3; strides in W1–2 [INFERENCE].
- **Pace controls the session.** Reps get a target. If 1 s fast early, slow down; if 3% slow on two reps, stop (threshold [INFERENCE]).
- **Mixed work:** runs at a stated gear, not all-out, so pacing stays learnable per movement (§4.9). Log splits; compare first run with last.
- **Recovery:** 48 h between Tue and Thu. No heavy squat or deadlift the day before Tue; squat Wed is fine. Easy jog or walk between reps; record jog quality, since recovery is the metric (§3).
- Rec-center track or measured ground for Tue. Treadmill acceptable Thu.

## Variables and formulas
- T400=70, T10k=3183 (s; 10k 2026-11-18). Tmile blank until W4.
- FF_0 = ln(T10k/T400)/ln(10000/400) − 1
- After mile: FF_s = ln(Tmile/T400)/ln(1609.34/400) − 1; FF_l = ln(T10k/Tmile)/ln(10000/1609.34) − 1
- P(d), race-equivalent time: provisional {{T400*(d/400)^(1+FF_0)}}; after the mile, {{T400*(d/400)^(1+FF_s)}} for d ≤ 1609.34, {{Tmile*(d/1609.34)^(1+FF_l)}} above [INFERENCE: two segments].
- Gear G, rep of d: {{P(G)*d/G}}. Gears: G400, G800, G1600 (speed endurance/VO2), G3000, G5000 (VO2/threshold), G10000 (threshold). Rep-to-gear mapping is mine [INFERENCE].
- Easy and recovery: talk/RPE (Seiler), not a formula.
- Limit: FF norms are 400→mile; stretching to 10k is unvalidated. Paces change only from tests, never session feel.

## Tests
- **Mile, fresh, W4, Wed 12/30** (easy Tue). The only new running test I need. Tmile above 6:20 (slower than 21.5% FF) points aerobic; below about 6:05, speed.
- **400, fresh, W8 Tue:** opener, then full recovery and easy running.
- **Drop the W5 10k.** The athlete calls the result representative; error is conservative. Retest it rested in W13, 48 h after CFT.
- **Retest W13:** 400 before Grace on one day (November order), mile on its own day, 10k Sat. Report FF_s and FF_l.

## Disputes
1. **Speed vs endurance:** neither dominates. 400 down 7–8%, 10k down 8–12%; 400→10k FF 18.6%. Train both; reassess after the mile.
2. **Easy runs vs none; 3 vs 4:** easy running is an intensity, so I keep it. Start at 3, 4 if absorbed.
3. **Polarized vs pyramidal:** my frame is gears, not a distribution (§8). I accept Seiler's hard-day count: two hard run days including running metcons. I oppose deleting threshold gears, or easy-only volume.
4. **My interval volume:** capped above; total mileage is others'.
5. **Variance vs fixed progression:** rotate format weekly, progress gears across weeks.
6. **TM, accessory volume:** defer to Wendler/Bare, provided Tuesday is protected.

## Settle with
- **FIRST:** one pace table; who owns threshold work.
- **Seiler:** hard-day budget, Thu slot, easy definition.
- **Wendler:** lift days around Tue.
- **Glassman:** Thu mixed work, variety, retest order.
- **Bare:** long run, weekly mileage, fourth run.
