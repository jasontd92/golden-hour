# Sign-off, wendler: app text as rendered (2026-12-01, branch d4cddd4, before live)

Read: all of check/signoff/wendler.md (33 lift blocks, the clean and jerk single and the W2 Tue back-off block), and in signoff/rules.md Lifting, When the training max holds, and the CrossFit Total lines. I recomputed every load from the training maxes (215/225/235, 135/140/145, 280/290/300): all right. Two doubts settled in the branch code: what a blank W7 result does, and how the log shows a single with no load.

## SIGN
w01-fri (the single starts empty, first step 45, Skip logs nothing, "Last sound single": as I asked), w02-mon, w02-tue, w02-fri, w03-mon, w03-tue, w03-fri, w04-mon, w04-tue, w04-fri, w05-mon, w05-tue, w05-fri, w06-mon, w06-tue, w06-fri, w07-mon, w07-tue, w07-fri. Week 1 Tue was signed on the live page.
Rules page, Lifting, holds and the Total lines: SIGN.

## NOT SIGNED
**w08-mon, w08-tue, w08-fri, w09-mon, w09-tue, w09-fri, w10-mon, w10-tue, w10-fri, w11-mon, w11-tue, w11-fri. MEANING, one line, the same in all twelve.**
Wrong: "Projected: assumes the Week 7 test passes. The loads change once its result is entered."
Ruling 14 says a blank holds the training max from the day after the test. The code still raises it (plan-formula.ts: a null result goes through raisedMax), and no date is read. So a missed or unentered test shows 10 lb too much (press 5), and W7's own line says it stays.
Either compute c2 from the day after that lift's test and drop the line, or replace it with: "Projected: assumes the Week 7 test passes. Test missed or no result entered: do not lift these loads; the training max stays until it is entered." The loads shown stay right for a pass.

**w12-mon. MEANING.** Third attempts (squat, press, deadlift): `{"kind": "fixedSets", "sets": 1, "reps": 1}` with no load. The log screen renders a single with no load as "Bodyweight", with no weight to enter, so the attempt he picks cannot be logged, and the Total depends on it.
Replacement: the same three sets with `"enterLoad": true`, and the caption "Attempt 3" in place of "Last sound single" on those steps.
The rest of w12-mon is as ruled and its numbers are right.

## WORDING, no block
- w02-tue, Back-off sets block: add More "Rest: 60-90 s." It shows on the press block only, where no back-off sets are left.
- w12-mon, attempts 1 and 2 have fixed loads, so a lighter attempt cannot be logged: allow the weight to be changed, or say "Lifted a different weight? Put it in the note."
- rules.md, Lifting, Hurt: "minus 7" should read "minus 7 (not under 0), read in the sick or hurt lines."
- rules.md, Lifting, The cut: add "(the Week 1 one if there was no session before the gap)".
- wXX Scaling under More repeats "Log"/"stop" lines that are now on the face; fine.
