# Coming back after missed days

Numbers are [INFERENCE] (sources: missed is dropped, injury first). The calendar never shifts. Missed is dropped, never doubled, never moved, except the named exceptions below.

## Inputs
- Mon 11-30 is excluded from this whole file: W1's own lines govern W1.
- Any test (10k, mile, 400, CFT, Grace, Fran, FGB, bike, skill tests) also needs no pain on a run or lift in the last 7 days, at any G.
- `G` (gap) = calendar days from the first missed planned session to the day before the return session, Sundays inside it counted. No planned session missed: `G` = 0, no rule applies.
- A logged ski day, run or session ends a gap.
- Reason: sick, hurt, travel, or other (did something else, could not make it; same as travel).
- Sick: the return day needs 24 h with no fever and no symptoms, else stay off. Hurt: no pain at rest, and two separate 30 min walks with no pain (not needed at G 1-2); any pain: stop, bike, tell the coaches. Two reasons: use the stricter.
- `M` = multiplier on planned run miles (warmup included). Then take the smaller of that and 1.10*longest_30d. If longest_30d is 0, use 3 in place of 1.10*longest_30d.

## Runs (easy first: the run is easy, RPE 4 or less, whatever was planned)
The missed Mon 11-30 (W1) is covered by W1's and W2's own lines; this section does not apply to it. Where two limits apply to one run (M, 25 min, the ski 0.6, the cap), take the smallest; multipliers never stack.

| G | Sick | Hurt | Travel, other |
|---|---|---|---|
| 1-2 | first run easy, M 0.7, at most 25 min | first run easy, M 0.5 | as written |
| 3-6 | first 2 runs easy, M 0.7; first long run back M 0.7 | first 3 runs easy, M 0.5 | first run easy, M 1.0 |
| 7-13 | first 3 runs easy, M 0.6; next 3 M 0.75 | first 4 easy, M 0.5; next 3 M 0.75 | first 2 easy, M 0.75 |
| 14+ | 7 days easy M 0.5, next 7 days M 0.75 | same | same |
While any run is easy-by-rule or under M 1: no Fri metcon run, Mon or Tue run; the metcon uses its bike.
Wednesday quality: the first Wed inside the easy runs is 25 min easy. At G 3 and up, the first Wed that is not easy-by-rule: reps x 0.75 rounded down (4x4, 5x5, 4x8 become 3; tempo miles x 0.75); the one after is as written. At G 14+ this applies to the third Wed (the first two are 25-30 min easy). G 1-2: sick or hurt and Wed is the first run back, it is the easy run in the table. Any other Wed at G 1-2 is as written if the last session was at or below its planned RPE, else 25 min easy. Hinshaw's Weds (W2, W6, W10, W12), only when one of them is the first Wed that is not easy-by-rule (at G 14+, the first or second): G 3-6: 8x200 becomes 6, ladder becomes round 1 then 600 and 400 then the 800 jog, Bombolini 2 sets, W12 3x200; G 7-13: 4x200, ladder 1 round, Bombolini 1 set, W12 2x200; G 14+: 4x200 at mile gear, then the G 7-13 dose. Next one as written. Paces never change.
Fri gear runs (W3, W9): bike 0.3 mi per run if an absence with G 3+ ended in the prior 14 days (hinshaw).

## Hard days
Earliest hard session (return day is day 1): G 1-2 the next planned one; 3-6 day 2; 7-13 day 4; 14+ day 8. A metcon, Wed quality run or test earlier than that is dropped and becomes 20-25 min easy; lifts follow the Lifting section. If the first hard day back is RPE 2 above plan, the next hard day becomes easy. Section 10 count: G 1-2 no change; G 3 or more resets it; a pending easy Friday stands to G 6 and is cancelled from G 7.

## Lifting [wendler]
All [INFERENCE]; my source has no layoff rule. Its nearest are a reset of about 10% after failed reps [SECONDARY] and "never miss reps".
| G | Sick or hurt | Travel, other |
|---|---|---|
| 1-2 | a lift on the return day or the next day: no FSL, no Joker; later lifts as written | as written |
| 3-6 | first session of each lift: no FSL, PR set, Joker or TM test set | as written |
| 7-13 | first session of each lift: main sets 65/75/85 x5 only | first session: no FSL, Joker or TM test set |
| 14+ | cut TM at the return, then the first two sessions of each lift 65/75/85 x5 only | first session of each lift 65/75/85 x5 only; no cut |
- "No PR set": stop at the set's stated minimum (W9 3, W10 1) and log no e1RM. "No TM test set": ramp sets only, `reps7_x` left blank even if a ramp set is not clean, so TM_c3 = TM_c2. "65/75/85 x5 only": at the current TM, no FSL, PR set, Joker or TM test. If the plan that day is lighter (W11), do the plan. W12's CFT is not in the table (Tests, and the CFT line below).
- **Cut (14+, sick or hurt):** for every lift, TM = MIN(FLOOR(0.9*TM_last,5), the TM this week's formula gives). TM_last = the TM used in that lift's last session before the gap (TM_x_c1 if none). It replaces the TM of the cycle of that lift's first session back, and later cycles build on it. So a raise earned just before the gap waits, and a failed W7 test is not cut twice. If that first session is W11 or the CFT, there is no cut. One cut per gap.
- **Hurt:** skip a lift that hurts. If one lift was skipped for pain while others went on, its G = days since its last done session minus 7 (not under 0), in the Hurt column.
- A new gap before the count is done: the stricter of the rest of the old rule and the new one.
- **Lifts in the hard-day window:** the hard-day rule drops the metcon, not the lift. The W7 TM test is a lift for this and follows the table. The lift stays in the reduced form above; on its own it is not a hard session.
- **Hold flags:** a missed session does not set them, except W3: skipped, or done as 65/75/85 only, hold1_x = 1. W3 done with main sets only counts as done. W6 missed or reduced does not set hold2_x; the W7 test decides. A missed or ugly rep in any session sets the flag.
- **CFT, if it runs:** when a sick or hurt gap of G 3-6 ended in the last 7 days, or G 7+ (any reason at 14+) in the last 21: attempt 1 is 0.85*E_x, and the 0.83 ramp single is skipped. Log attempt 1 fast, yes or no. Yes: attempts 2 and 3 as written. No: attempt 2 is 0.92*E_x and attempt 3 is at most FLOOR(k_x*A2_x,5).
- **Ski:** a squat or deadlift session dropped for skiing: the next session of that lift has no FSL; otherwise as written.
- **11-30 to 12-05:** the missed W1 Mon is covered by the pieces' own "not back to normal" lines, not by this table. W2 Mon squat already starts at 65/75/85 and keeps its FSL.

Cut order if time or legs are short: Thu trunk, Tue accessories, then FSL, main sets last.

## Metcons, skills, accessories
- First metcon back: sick G 1-2, drop one round (or 2 reps per set); G 3-6, 0.75 of the rounds; G 7 and up, RPE 6 or less, no benchmark. Hurt: only movements without pain.
- First ladder or skill session back: 3 sets. Bare's superset, first session back (G 3+, or sick or hurt at any G; G 1-2 travel or other: as written): 2 rounds at RPE 7, the last logged loads, stop at 8 reps (6 from W8), no added load or tempo. G 14+: row at FLOOR(0.9*last,5); same dumbbells, stop at 6 reps; vest 10 lb less (none if that is under 20). Skip what hurts. This session does not feed the load rules: the next Tuesday uses the last load from before the gap. If the plan that day is lighter or sets a baseline (W8), do the plan; a W1 baseline first done that day is 2 rounds at RPE 7 and those loads stand [INFERENCE]. Trunk: skip freely. A missed baseline (W1 Tue, W2 Tue, W2 Thu, W8 Tue) uses the named fallbacks in the pieces and months' rules.

## Tests
- In-block benchmark (Fran W2, Diane W6, Row 5k W8, Grace W9, MI #3 W10) missed, or inside the hard-day window: dropped, not moved. W7 TM test: skipped means TM_c3 = TM_c2. C&J single (W1 Fri) missed: no CJ, use the no-CJ loads.
- Mile and 400 (W4, W8, W13), the stricter of FIRST's and Hinshaw's numbers: travel/other G 1-2 as written, with the pain check. Otherwise run only on back day 4 or later (G 1-6), 11 or later (G 7-13), 15 or later (G 14+), with no symptom that morning and no pain on a run in the last 7 days, and only if that run is neither easy-by-rule nor under M < 1. If not: W4 moves once to W6 Wed, replacing the ladder, and is dropped if that day fails too; W8's 400 is dropped, T400 stays 70; W13's pair is fixed to the calendar, each judged on its own day and dropped if it fails, never moved. If one is run, FF_s is blank.
- 10k (W12 Sat): run only if the last sick or hurt gap of G 3+ ended 7+ days before, the last G 14+ ended 14+ days before, and longest_30d is 5.7 or more, and only if that run is neither easy-by-rule nor under M < 1; otherwise dropped, easy MIN(6, 1.10*longest_30d) at that M. 5.7 to 6.59: no 1 mi warmup, warm up on the bike. Below 5.7: dropped, easy MIN(6, 1.10*longest_30d) instead, T10k unchanged.
- W12 CFT, W11 retests, and W13 retests other than the mile and 400: run if the return is 4+ days before (G 1-13) or 8+ days (G 14+) and nothing hurts; otherwise dropped. A dropped retest stays blank; nothing is replaced by an in-block value.

## Ski days (unconfirmed, 12/26 to 1/2)
- A ski day replaces that day's planned session; it is never doubled or made up, and does not set hold flags. It does not enter longest_30d.
- A counting ski day is logged RPE 5 or more, or RPE not logged; RPE 4 or less does not count. Three hard days used in a Mon-Sat week: the rest are easy. The day after a counting ski day has no metcon, Wed quality run or test: it becomes 20-25 min easy, or is dropped if you ski again. After the last counting ski day, that one easy day is enough. Ski days neither add to nor break the section 10 count. Lifts follow the Keep line below.
- Run the day after a counting ski day: easy; a Wed quality there is easy at 0.6 of its miles.
- Keep, in this order, on non-ski days: (1) squat and deadlift main sets, (2) press main sets, (3) Sat long run, (4) Wed run, (5) pull-up and skill work, (6) Thu run, (7) metcon, (8) accessories. Squat and deadlift main sets need a day after the last ski day; otherwise they are dropped.
- A Sunday ski day counts toward the Mon-Sat week that follows it, and toward the day-after rule. 3 or more ski days in that week: at most 2 runs, both easy, Sat long at 0.6; no Tue, Fri or Mon run; no test. Wed 12/30's run and Fri 1/1's lift stand only if the rules above allow them.
