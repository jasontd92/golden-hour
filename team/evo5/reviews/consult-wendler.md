# Consultation, wendler (2026-12-01)

## URGENT
- **evo5-w01-tue (today), Shoulder press. MEANING.** Source Scaling: "Not back to normal: main sets only, no FSL. Still unwell: rest; dropped, not made up." App shows only the first half on the block; the rest line is under More, and he was ill yesterday. Replace the note with: "Not back to normal: main sets only, no back-off sets · Still unwell: rest; dropped, not made up". The prescription itself is right and can be trained as shown: 90, 100, 115 x 5, then 3 x 5 at 90. If it cannot change in time, main can tell him that one sentence.
- Wed Dec 2 and Thu Dec 3: nothing of mine.

## 1. Late items
I read each item and the current rules-return.md Tests and Lifting sections.
- **62** APPROVE. 10k only; no lift or CFT effect.
- **63** APPROVE. 10k and its warmup, the Saturday after the CFT; no lift effect.
- **64** APPROVE. Mile and 400 only.
- **65** APPROVE. The CFT line keeps its 4+ and 8+ day gate and the "nothing hurts" check, and my CFT attempt rule in Lifting still applies.
- **66** APPROVE. 10k threshold; no lift effect.

## 2. Conversion choices
- **B1 OBJECT, in part.** Projecting a pass before the test is fine as a projection. A blank is still a raise after the test day: plan-formula.ts turns null into c2 + 10 (press + 5). Source: "ISBLANK -> c2", "a skipped test leaves TM_c3 = TM_c2". A forgotten or unentered test raises the bar 10 lb. Replacement: until W7's test day for that lift a blank is a projection, labelled so; from the day after it, a blank means c2. `skipped` and under 3 (FLOOR(0.9*c2,5)) are right.
- **B2 APPROVE** for my lifts: it changes none of their loads or sets.
- **B3 N/A.**
- **B4 OBJECT unless these are visible in the app:**
  - (a) Hold rules. W1-W3: a missed or ugly rep, or a skipped W3 session of that lift (or W3 done at 65/75/85 only), holds that lift's W4 training max. W4-W6: a missed or ugly rep holds the W8 one. The app's `missedRepInCycle` values are hand-set in plan/inputs.json; a log entry does not set them. Today W4 shows 225/140/290 whatever he logs. On each lift block in W1-W6 show: "Log every set as clean or not. One missed or ugly rep: the next training max does not rise". On all three W3 blocks add: "Skipped: the training max does not rise". The app's W3 Fri line already says it; W3 Mon and W3 Tue do not. Someone must own moving the log into inputs.json before W4 Mon and W8 Mon.
  - (b) The Thursday rule (section 3, Fri blocks).
  - (c) The W7 result (section 3).
  - (d) rules-return.md Lifting: a "Missed days? Read this first" pointer that he can reach from the app. Without it the app prescribes full FSL, PR sets and the TM test on his first day back from illness.
- **B5 N/A:** no "tell the coaches" line is in a lift block of mine.
- **B6 APPROVE the numbers, OBJECT to two displays.** Recomputed by hand from inputs.json and read plan-formula.ts and strength.ts (rounds to 5, as MROUND). Training maxes 215/225/235, 135/140/145, 280/290/300: right. PR-set targets W9 squat 7, press 7; W10 squat 4, press 5, deadlift 6: right. Joker 145: right, with its conditions and place before back-off sets. CFT ramps, attempts and caps 260/165/340 at November's maxes: right. The displays: W7 reads "225 x 5+" (press 140, deadlift 290), and the CFT (both in section 3).
- **B7 OBJECT**, as listed below.

## 3. Blocks
Read: every block of mine in weeks 1-13. Counts: W1 2, W2 3, W3 3, W4 3, W5 3, W6 3, W7 3, W8 3, W9 3, W10 3, W11 3, W12 1, W13 0: 33. I also read the warm-up block of each of those sessions. W1 Mon is absent because it was missed, as it should be. W8 and W11 lift blocks: faithful.

MEANING
- **evo5-w01-fri, Deadlift.** Source: the C&J single is its own 12 minute piece, logged as `CJ`. App: one paragraph inside "Deadlift", with no set to log and no test tag, so the number that later metcons use has nowhere to go. Replacement: a separate block before it, "Clean and jerk single | 12 min", same text, one loggable single named Clean and jerk; Deadlift then 9 min.
- **evo5-w02-tue, Shoulder press.** Source order: "main sets, rest 3 min, glassman's HSPU baseline, then FSL". App lists main and back-off sets in one block, the max after it, and drops the 3 min. Replacement: three blocks in order (main sets; handstand push-up max and pull-ups; back-off sets 3 x 5), or the note "Main sets, rest 3 min, then the handstand push-up max and pull-ups below, then come back for the back-off sets".
- **evo5-w02-fri, Deadlift.** Source, month 1 rules: "If Thu's run goes above RPE 4: FSL 5x5 becomes 3x5". Not in the app. Add note: "Thursday's run went above RPE 4: 3 x 5 back-off sets instead of 5 x 5".
- **evo5-w03-fri, evo5-w04-fri, evo5-w05-fri, evo5-w10-fri, Deadlift.** Same rule, "3x5 is dropped". Not in the app. Add note: "Thursday's run went above RPE 4: no back-off sets".
- **evo5-w07-mon, evo5-w07-tue, evo5-w07-fri.** Source: "100% TM for reps, stop at 5". App's set renders "5+", which says five is the floor; the note says the opposite. Replacement: last set "for reps, stop at 5" with no plus sign, not amrap from 5. Add to Read it: "Under 3: the training max drops 10%. Skipped, or left blank: it stays." Source Main also says "No FSL, no Jokers"; the block has no back-off sets, and one line "No Joker" is enough.
- **evo5-w09-mon, evo5-w09-tue, evo5-w10-mon, evo5-w10-tue, evo5-w10-fri, the PR set.** Source: "at least 3 (W9) or 1 (W10), target N. Reaching the target ends the set; stop earlier with one rep left in the tank. Log load and reps". App: only "N reps ends it". The stop rule is missing, so a target reads as a demand. Replace the note with: "Last set: at least 3 (W10: 1), stop at N, or sooner with one rep left in the tank. The target is a stopping point, not a requirement. Log load and reps".
- **evo5-w09-fri, Deadlift.** Source: "minimum reps, no PR set". App shows 3, 3, 3 with no such line, the week after squat and press PR sets. Add note: "Three reps and no more; no PR set today".
- **evo5-w10-fri, Deadlift.** "drop back-off sets if the back is tired after the PR set" is only in the why line. Add it to the block note.
- **evo5-w12-mon, CrossFit Total. Missing numbers.** Source: E_x uses the better of November's max and the best W9/W10 PR-set e1RM (a failed W7 test: that PR set, else TM_c3/0.85). The app uses November only, and TM_c3/0.85 if failed; plan-sessions.ts never reads best_x. If a PR set beats November the attempts come out light; if the lift failed W7 and then had a PR set, the PR set is ignored. Replacement: add best e1RM per lift to the inputs and apply the E_x formula, with the e1RM = w*r*0.0333 + w.
- **evo5-w12-mon, CrossFit Total. Missing rules.** The attempts look like more ramp singles. Replacement labels and text, per lift: "Ramp" over the first four sets (More: "Rest about 1 min. Press and deadlift can skip the first set."); "Attempt 1: must be easy"; "Attempt 2: a lift you expect to make"; "Attempt 3: by feel, up to 260 (165, 340): full jump only if attempt 2 was fast, about half if slow, none if it was a grind". "Rest 2-3 min between attempts." Add to the note: "never go up after a miss; one repeat at the same weight". Add Log: "best good weight per lift and the total". These are stop rules on maximal lifts and must be on the block, not under More. The cap assumes attempt 2 as listed; if he lifts less, use FLOOR(k*attempt 2,5), or RM + 5 if larger and E is at least RM.
- **evo5-w12-mon, after a gap.** rules-return.md's lighter attempt 1 is not in the app: add to More: "Back from missed days in the last three weeks? See the return rules for attempt 1."

WORDING, please change
- Week 3, 4, 5, 6 and 8 why lines and Scaling say "Leader 1", "Leader 2", "Anchor"; W9-W10 say "PR set", "5/3/1 week", "Joker". He has asked for abbreviations and names explained. "Leader 1" = weeks 1-3, "Leader 2" = weeks 4-6, "Anchor" = weeks 8-10; a PR set is the last set for extra reps up to a target; a Joker is one extra heavier single.

Accepted without change: "FSL" to "back-off sets"; main-set "5's PRO, no extra reps" shown as plain x 5; [INFERENCE] tags dropped; "training max then holds"; box jumps and general warm-up moved to a Warm-up block; "If MROUND gives a load you lack plates for" (he has 2.5s).

## For Bare
W7 Tue: your superset (2 rounds, only if FIRST's run is dropped) has no block or line in the app.

## For Glassman
W1 Fri and W2 Tue touch your pieces (C&J single, HSPU order). The Every session text (session RPE, label, fatigue trigger) is not in the pages I was given; Seiler's to rule.

## Sign
I sign the loads, sets and reps of all 33 blocks. I do not sign the week 12 CFT, the three W7 tests or the five PR-set blocks as shown until their MEANING lines are fixed; the other blocks I sign with the notes above added. Today's press is safe to train as shown with the rest line told to him.
