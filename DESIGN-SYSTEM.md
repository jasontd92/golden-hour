---
paths:
  - "src/**/*.svelte"
  - "src/lib/ui/**"
  - "e2e/**"
---

# Design system

How Golden Hour currently meets `DESIGN.md`: its destinations, states, tokens and components. It is not a canon. It is a store of patterns, kept so that the same thing looks and behaves the same way across the app.

It can change at any time to meet `DESIGN.md` better. Agents manage it: a pull request that changes it names the principle the change serves, shows screenshots before and after, and merges like any other change. `DESIGN.md` stays the athlete's, and only they merge changes to it.

Because the file unifies patterns, a change to it is a change everywhere. The pull request that changes a pattern finds every screen and component that uses it and brings them all into line, or lists the ones it leaves and why. A pattern changed for one screen and left stale on the rest is a defect.

Where this file and `DESIGN.md` disagree, `DESIGN.md` wins and this file is the bug. Where this file and a screen disagree, the screen is the bug, unless the same pull request changes both.

New UI composes what is here, and a new state, token or component variant is a change to this file.

## 1. Destinations
- Desktop starts at 1024 px. **Between 768 and 1023 px** the app uses the phone layout centred in a 430 px column. This is deliberate.
- On phone the primary action sits in the bottom third.

| Destination | Phone | Desktop | Holds |
|---|---|---|---|
| **Today** | tab | the plan pane's default selection | today's session or the next one; the record's open items, as a strip of the last 7 days' marks (hidden when nothing is open); the coach's newest update as one row, until it is opened (phone) |
| **Plan** | tab (week view; `‹ Week N-1 · This week · Week N+1 ›` under the header, URL `/week?w=N`) | tab (13-week grid and pane) | days, weeks, phases, time off, locations; under a week not yet written, the coach's outline of it |
| **Progress** | tab | tab | benchmarks, lifts, history, charts |
| **Day** | pushed from Plan or search | pane selection | one session, its log, its day actions |
| **Session** (logging) | full-screen mode | the same mode in a centred phone column | the guided log flow |
| **Rules** | pushed, linked from every time-off state and from Plan | same | return rules |
| **Sync** | pushed from the sync mark, or the quiet Sync link on Plan | same | token and pending count |
| **Coach** | pushed from the quiet Coach link on Plan, or Today's coach row | same (the Coach link in the nav) | when the next week is written; each coach update, newest first, grouped by week; what makes the coach act and what it reads when it writes |
| **Coach update** | pushed from Coach or Today's coach row | same | what the athlete's record raised, each changed day before and after with the coach's why one tap down, and the week's numbers before and after |

Rules:
- The same destination has the same name everywhere. Destinations both devices have use identical labels. Desktop has no Today tab: Today is Plan's default selection.
- **Any device can train today.** Today's session offers Start, then Continue, wherever its day is shown: Today, Day and the desktop pane. The phone is the likely choice, never a requirement. A block with no sets to mark (a metcon, a run) is timed and scored in Session, so without this it has no way to be logged. A future day offers neither, except the next session on the phone's Today.
- A pushed screen has a back control at its top left: a chevron followed by the name of the screen it returns to. It returns to where it came from; opened from outside the app, it returns to its parent tab.
- The highlighted tab on a pushed screen is where the destination lives (Day, Rules and Coach → Plan; Progress detail → Progress). The back label says where you came from, so the two may differ. Sync belongs to no tab and highlights the tab it was opened from.
- The active tab is marked by more than font weight: an indicator, or a filled icon.
- **Session is a mode.** It has no tab bar. The screen stays awake for all of it, through sets and rest that runs over as well as timers, until the session is saved or left (principle 12). After two hours without a tap, longer than any block runs, the phone may lock again: it was put away. Exit is always the top-left back control, and Finish is always at the top right, quiet, from the first set to the saved screen. Before Save on the session step Finish is shown but unavailable; after Save it returns to Today. From a set, Finish ends the sets and goes on to the timed work still ahead; from a setup or timed step it goes to the session step. Every step's header carries a kicker (`<weekday> · <session>`) above the step title, and the step's primary sits in the bottom third.
- **The guide follows the plan's order.** It walks sets, setup blocks (a text-only skill or strength block with work after it, such as Transition) and timed work (a metcon, intervals, a steady run or bike) as the plan lists them, and only then the session step, which asks for the whole-day RPE. The step title of a setup or timed step is its block's name, and "Next" always names the step that comes next by name and amount ("Transition · 5 min", "Easy run · 25 min"); it says "Session" only when nothing but the session step is left. **A result is asked for where its work ends:** timed work with more work after it (a couplet before rows, a mile before an easy run) takes its own score, splits, reps or distance and duration on its own step, under the finished time or behind Enter score (Enter times for intervals), and Next goes on. The last timed work is asked for on the session step, which comes straight after it. Nothing is required, and the session step shows every result again, filled in, to check or fix before Save. What was typed survives a reload. Warm-up and cool-down stay on Today. A past day is not walked through setups or steady work, since it only fixes the record.
- Search sits in one fixed slot on every screen that offers it, shown as a field with a magnifier icon, not as a bare word: top right of the phone's top bar, and the end of the desktop nav bar. On desktop the nav bar spans the full width on every page; only page content may use the centred column.

## 2. State vocabulary
Every screen that shows a day, block, set or sync state uses this table. A new state gets a row here before it gets a pixel. Labels are for assistive tech and tooltips; marks are what is drawn.

### Day
| State | Meaning | Mark | Primary action | Secondary |
|---|---|---|---|---|
| planned | future session | none (default) | — | Where, Time off |
| today | today's session, not started | `--accent` outline on the date | Start | Where, Time off |
| in progress | any set logged and no session save, on any date | partial ring | Continue | Mark done, per block (no Time off or Add activity) |
| done | session saved, on any date; blocks left unlogged show `n/total` | check | Review | Add note |
| not logged | past session with no record | hollow ring in `--text-primary` | Log it | Time off |
| off | time off recorded (sick, hurt, travel, other, unavailable) | reason glyph, muted | I'm back (when open-ended) | Change, Rules |
| away | not at the home location, set in the app or planned there by the coach | location glyph; on the desktop grid only on a day with no other state mark | — | Change, Remove (stays set in the app; Undo stays in place) |
| away, not yet planned | a stay set in the app that the plan does not reflect yet; resolves in place when the coach rewrites the day | location glyph with a broken outline and no centre dot, plus one line on the day: "Still planned for <place> until the coach rewrites it." | — | Change, Remove |
| rest | no session planned | the word "Rest", muted | — | Add activity |
| holiday | named calendar day | the holiday name, muted | per underlying state | — |
| before the plan | a day before week 1 | none; announced as "Before the plan", never as Rest | — | — |

There is no separate "partly done" state: a session is done once saved, and in progress until then.

The day's state lives in the screen header's meta line as its Mark plus its word from this table. On phone the state's primary action is docked in the bottom third; quiet secondaries sit under the header.

The same action keeps the same verb in every context. The time-off entry is "Time off" on past, present and future days; "Missed", "Sick" and the rest are reasons inside the sheet.

### Block and set
- Block: minutes by default, `n/total` while partial, a check when complete.
- Sets: one dot per set, hollow to do, filled done. The current set is the next hollow dot. The rounds of a for-time workout use the same dots.
- **A saved set stays open to be put right** (principle 9). In Session it takes a note, added or edited, for as long as its rest runs. On its day, Today, Day or the desktop pane, Correct sets sits beside Mark done or Undo in any block with sets on record, whoever logged them and however long ago: each set's weight, and its reps or seconds, between a − and a +, saved on each tap. "Mark done" says the rest went to plan, as Done does on an untouched stepper, so the coach is not told the two apart; the set that fell short is corrected here. The block's line shows what was done beside what was planned, and names the weight only when it differs ("✓ 5 at 230 lb").
- Effort: a hard session or block carries the effort dot in `--effort`. It never shares a colour with done, today or action.
- Data quality: a conflict between sources is a small hollow ring with a tooltip and a text alternative ("Sources disagree").

### Coach update
An update is one decision of the daily coach tick. What it changed is computed from the week before and after it, never from model prose; only an outline shows the coach's own words, because its intents are the decision.
- Applied: nothing (default). Its title says what it did: "Wrote week N" (the weekly write, from Friday, skipped while that whole week is off) or "Rewrote <days>" (the days that changed).
- Outlined: "Outlined weeks 6–8" ("weeks 6, 7 and 10" when they do not follow on), the coach's decision about how the weeks ahead take a trip or days off. Its caption names each test it moved or dropped. Its page shows the days that caused it, each with its week, the intent for each week, and each test's old and new week, or "Back to week 8" for one that returns to its own. Once a later outline takes over it says "Replaced"; once its trip or days off change ahead of their week, "Ended" and the day the coach saw it.
- Outline on Plan: a week the outline speaks of and the coach has not written shows "Coach's outline" under its days (phone) or its numbers (desktop): the intent, which opens the update, then each test as "To week 10", "From week 8" or "Dropped". A written week shows none, because its sessions say it. It sits below what is always there, so nothing moves (principle 8).
- Tests left out: a write that had no day for a test adds "1 test left out" to its caption and names the tests on its page.
- Failed, still open: "Couldn't write week N", "Couldn't rewrite <days>" or "Couldn't outline week N", with "Tries again tomorrow" in muted text on the day it failed and "Not applied" after it (the next tick retries only if the reason still stands); after the second failure for the same reason, "Stopped after two tries" in `--attention`. A failure leaves the feed once a later update replaces it: one that answered the same things, or a later night's change to the same week. A later week written after it does not answer it: it stays while its own week lasts, and leaves once that is over. A failed outline is answered by the next outline, or by its week being written.
- What the record raised is drawn with the day marks above: `off` with its reason glyph (time off set ahead, or a main-lift day marked off after it was missed), `away` drawn broken (a stay the plan did not fit, or a day back at home it still had away, labelled "Home again"). A day with nothing logged raises nothing: it may have been trained, and it stays open on Today until the athlete logs it or marks it off. Updates from before 2026-12-20 may show `open` for such a day. The weekly write itself raises nothing and shows no mark; when it also takes on days off set in the week it writes, or a lift missed with no day left in its own week, it shows their marks.
- A changed day says what it replaced in one caption: "Was <title>", "Moved from <weekday>", "New" or "Edited". A dropped day shows "Rest", muted. Unchanged days are not listed.
- The week's numbers (sessions, hard sessions, minutes, steady running, running in workouts) show the new value, and the old one before an arrow when it moved; a list row carries only the changes ("−1 hard · −25 min").
- New: the newest update not yet opened on this device, from the last 7 days. It is one row on Today, below the session so it never moves the blocks (principle 8) ("Coach rewrote Wed–Sat"), with its marks, and clears once Coach or the update is opened.

### Sync
- Synced: nothing (default).
- Pending or offline: one sync glyph, muted, linking to Sync: in the layout's top slot on phone and at the end of the nav bar on desktop. It never displaces the title.
- Failed: sets are waiting that cannot leave the device (no token, or the token was refused). The same glyph in `--attention`, and Sync says in one line what to do.
- Sync also has a quiet permanent link on Plan, so it is reachable when nothing is waiting.

## 3. Colour
Each colour role below has one meaning (DESIGN.md §4).

| Token | One meaning | Used for |
|---|---|---|
| `--accent` | **act, or now** | the primary button, the selected choice, the today outline, a running timer |
| `--effort` | **hard** | the hard-day and hard-block dot, nothing else |
| `--attention` | **needs you** | a failed sync, an invalid field |
| `--text-primary` | content | titles, values, the done and not-logged marks |
| `--text-muted` | secondary content | labels, metadata, quiet actions |
| `--bg-glass`, `--border-glass` | surfaces | rows, chips, sheets, inputs |
| `--scrim` | backdrop | behind a modal sheet or dialog, nothing else |

- A `--bg-glass` swatch does not meet 3:1, so it never carries a state alone.
- Under protan simulation `--accent` approaches `--text-primary`, so the today outline and a running timer also differ by shape or position, never by hue alone.
- No raw colour literals outside `src/lib/ui/tokens.css`.
- Dark only. A light theme would need a token pass first, never per-component overrides.

## 4. Type, space and shape
**Type scale.** These are the only sizes, each a named token in `tokens.css`, each with one role.

| Token | px | Role |
|---|---|---|
| `--type-caption` | 13 | captions, keys, metadata under a value |
| `--type-secondary` | 15 | secondary text, quiet actions, kickers |
| `--type-input` | 16 | text inputs (below 16 px iOS zooms the page) |
| `--type-body` | 17 | rows, body, buttons |
| `--type-title-3` | 22 | sheet titles |
| `--type-title-2` | 28 | pane and detail titles |
| `--type-title-1` | 34 | screen titles |
| `--type-metric` | 44 | steppers, rest timer, stats |
| `--type-hero` | 80 | the one number that matters on a logging step |

- Numbers (loads, reps, paces, times, table dates) are set in Geist Mono with tabular numerals, and are the largest thing in their row. A trailing number in a row is at least the row label's size (`--type-body` by default).
- Weights: 400 body, 600 emphasis, 650 titles and hero numbers.

**Spacing:** a 4 px grid, as tokens `--space-N` where N is px ÷ 4 (`--space-1` 4 through `--space-12` 48). Off-grid spacing is a defect. The phone gutter is 16 px for rows and 24 px for headers; the desktop gutter is fluid, 24–48 px.

**Radius:** 8 for marks and chips, 12 for inputs and small buttons, 16 for buttons, sheets and cards, 999 for pills. A radius never exceeds half its shape's height, except `--radius-pill`, which is the full-round shape by definition.

## 5. Components
Shared components live in `src/lib/ui/`; CSS is not copied between features.

- **Screen header:** kicker (where in time), title, meta line (minutes, the planned RPE, the state's Mark and word, last score). Before the day is saved the target reads "Planned RPE 8", unless the day is off; after, it follows the rating, as on the saved screen: "RPE 6 · planned 8". It is the same on every screen, and nested panes use title-2. In Session mode the kicker is `<weekday> · <session>` and the title is the step.
- **Row:** leading label, optional marks, trailing value. At least 52 px tall, with a border between rows and a pressed state. Rows that navigate show a chevron on phone. On desktop, a row that leaves the page (rather than selecting into the pane) also shows a chevron (`leaves`, inside the desktop view). A fact list (`<dl>`, label then value) uses Row's sizes and dividers without a pressed state.
- **Disclosure:** native `<details>`/`<summary>` with a rotating chevron at the right edge of the summary. Used for blocks, Why, More and Rules sections, never for a primary action.
- **Button:** `primary` (accent fill, 56 px tall, one per screen), `secondary` (glass fill), `quiet` (muted text, still a 44 × 44 target). An emphasised action that is not the primary is `secondary`; there is no accent-text variant. A disabled primary is a glass fill with muted text, never a dimmed accent, and says why on a reserved line above it when the reason is not obvious. A disabled quiet button has no fill to swap, so it is dimmed, and says why the same way.
- **Segmented choice:** one component for chart ranges, the time-off span, gear and the effort scale. The selected segment has an accent fill. The whole-day effort scale never shows the planned RPE, nor does any text on that step: seeing it pulls the rating towards it. A set's own scale follows its work. When sets of two movements alternate, both ask for their effort or neither does, so it is never unclear whose effort is meant.
- **Hold step:** a set held for time (L-sit, plank) reads in seconds, never reps. Before the hold, its target ("10", "15-20") is the hero value with the coach's setup above it, and nothing asks for a number: a hold is done to its target and corrected after. Start is the primary; Done and Add a note sit in one quiet row under it, so a hold timed elsewhere can still be logged. Once it is saved, the seconds held sit between a small − and + for as long as the rest runs, with the effort scale under the rest when the set is rated. A past day has no Start: the seconds are a stepper and Done is the primary.
- **Stepper:** −, value, +. Its buttons are 64 px; the value is metric or hero size.
- **Sheet:** a bottom sheet on phone, a centred dialog on desktop. Its title asks the sheet's question ("Why no session, Tue Dec 8?"), and so does every later step's title ("Sick, for how long?"), close sits top right, and choices save at once with Undo.
- **Mark:** one `Mark` component with `kind` = `hard | done | partial | open | off | away | conflict | sync` (`sync` is muted, `--attention` when failed; `away` is drawn broken when `pending`). It is the only way a state is drawn (§2). Today is not a kind: it is an outline a container applies (`.mark-today`). On a dense grid, marks flow inline before the label and stay with its first word, so the label wraps under them; a number and its unit never split across lines.
- **Trend:** a small sparkline of recent dated results, drawn so up is better, with the latest point dotted and a text alternative that names the direction ("Trending better over the last 5 results"). It is a chart, not a state mark, and is drawn in a fixed column.
- **Input field:** a caption label above, the unit after the value, `--type-input`, glass fill, `--border-glass`, `--radius-md`. When invalid, its border turns `--attention`. In Session mode its error shows on the primary's reserved reason line ("Fix the distance"); elsewhere it shows beside the field.
- **Whiteboard:** the timed workout as written: its scheme ("AMRAP 20", "3 rounds for time"), one line per movement, and the block's notes in caption. It sits above the timer for as long as the timer is open: before the start, while it runs, and when a finished timer is reopened. Steady work is one line ("18 min bike") with its block's notes. The score step after the timer does not repeat it. During intervals the movement being worked is marked with an `--accent` bar at its leading edge and weight 600, never with colour alone. Movement lines are written by `src/lib/ui/workout-text.ts`, the same text as Today's block lines.
- **Setup step:** the block's text at title-3, a countdown of the block's minutes at hero size that starts by itself when the work before it ends and counts over past zero like rest, the next step's name, and Next as the primary. When it opens the session there is nothing to count from, so it shows the minutes without a clock.
- **Empty state:** one line saying what will appear here and when. Never a blank region.

## 6. Feedback, motion and touch
- **Press:** `scale(0.97)` at 140 ms on every tappable thing except steppers. Steppers are high frequency, so they change fill instead.
- **State changes:** under 250 ms, ease-out. Disclosures use the existing 200 ms reveal. Respect `prefers-reduced-motion`.
- **Writes:** optimistic. The new state shows at once, and Undo stays in place for as long as that state lasts.
- **Timers:** a running timer is accent and the largest thing on screen; while rest runs, the logged value steps down below it. A finished or overrun timer turns to `--text-primary` or muted.
- **Steady work:** after the get-ready count the clock counts down the planned minutes and ends by itself; Stop, Skip timer or Finish ends it early. The time done fills Duration, and never replaces a duration already typed. On a day that also has a score or interval times, Distance and Duration sit under the steady block's name, below them, or under "Total" when the day has no steady block. When a timed step has more work after it, its finished time stays up, with its result field under it, until Next.
- **Interval times:** an interval workout that is not all timed stations (4 x 800 m) is logged by round: one m:ss field per round, under the block's name. Next on the timer ends the round's work (a second tap within a second is ignored) and starts its rest, and the measured time fills that round's field, never replacing one already typed. The rest shows the time of the round just done. Enter times opens the fields while the timer keeps running and sounding behind them. Blank rounds are allowed; a bad one holds Save with "Fix the times". The times show on the saved screen and on Today's block line.
- **Cues:** every timer sounds the same way, at full volume, because it competes with music. Tones are round, not buzzing: a fundamental from 587 to 1047 Hz with a quiet third harmonic, which gives up about 3 LU to a full-scale square wave and has little above 3 kHz, where a tone turns shrill. Short beeps count the last three seconds. Work starts with two rising tones and the spoken word "Work"; rest, also after a set or a hold, starts with two falling, lower tones and "Rest"; a workout, or a hold the clock ends with no rest after it, ends on three equal tones. A change that stays within work (the next minute of an EMOM, the next station, the low end of a hold's range) is one long tone. "Work" is said only when work has begun: a clock that has just started, or a set that needs none. The end of a rest before anything that still waits for Start, and the end of a setup, is one long tone. A cue comes on a tap as well as on the clock, and never stands alone: the screen shows the same change.
- **Timer again:** Timer on the session step opens the scored piece's timer. The same button, as Hide timer, folds it away. A finished one stays open to be read or reset; Reset takes back what that run filled in, and leaves what was typed.
- **Hold timer:** one Start runs every set of a hold. The first Start gives a 10 s get-ready count, because the athlete has just tapped and is not in position; after that the rest is the get-ready count: at 10 s left its label turns to "Get ready" with the long tone, and at zero the next hold's clock is running. The clock counts up beside its target ("of 15 s"), because the number on the clock is the number that is logged; a range marks its low end with the long tone and stops at the high one. When a hold ends, by the clock or by Stop, the set saves itself and the rest starts, with Undo in place, because hands are busy. During the rest the primary is Skip rest, which leaves 10 s to get into position. A rest that runs out while the app is in the background starts nothing: its primary reads Start. Reset stays beside the clock and stops the run there. Stop and Skip rest are unavailable for the first second after they appear, so a tap meant for the button before them does nothing. Finish is unavailable while the clock runs; leaving the screen abandons the hold and its set stays open. While a note is being typed the next hold does not start by itself either: its primary reads Start. A new movement never starts by itself, since it has to be set up first.
- **Round counting:** a workout paced by rounds (an AMRAP, or for time over more than one round) makes "Round done" the primary while its clock runs, in the bottom third. It is 88 px tall, taller than other primaries, because it is tapped mid-workout without looking. During the get-ready count it is shown but unavailable (`DESIGN.md` principle 8). The count sits under the clock: a number for an AMRAP, set dots for a fixed round count. The last round's time sits under that, and Undo round sits under the primary for as long as there is a round to undo. On a for-time workout the last round's tap reads Stop and stops the clock. The finished timer lists every round's time. When an AMRAP ends, the rounds counted fill its score, and a caption under the field asks for the reps of a part round. The round times save with the session and show on its saved screen. Reset stays beside the clock, away from the primary. Timers paced by the clock (EMOM, timed intervals) take no taps, and an interval ended by distance or reps takes only Next: they show the minute or the movement and round, and what comes next.
- **Station reps:** an interval workout of timed stations (Fight Gone Bad) is scored by reps at each station. During each rest, the timer shows that round's row of the grid to fill: one numeric field per station, labelled with the station's name. The score step shows the whole grid (a row per round, a column per station, each field 44 px tall) with the running total under it. Blank fields are allowed; a bad one holds Save with "Fix the reps". The total shows on the saved screen and on Today's block line.
- **Targets:** 44 × 44 pt minimum in both dimensions. A row of ten choices wraps into two rows of five rather than shrinking below 44.
- **Reach:** the primary action sits in the bottom third on phone. Rare or destructive actions never sit next to the primary action.
- **Platform:** safe-area insets; hover styles only on fine pointers; no information is hover-only, and every tooltip has a tap equivalent.
- **Keyboard (desktop):** every action is reachable; grids move with arrow keys; Escape closes the topmost layer.

## 7. Words
- Buttons: Start, Log it, Save, Undo. Status words come from §2 and nowhere else.
- Coach updates are named by what the coach did, in the past tense: Wrote, Rewrote, Outlined, Couldn't rewrite (§2).
- Relative time for the recent past ("9 months ago"); the exact date is one tap or hover away. A value with no known date shows "Undated" where its recency would be.
- Units: lb, reps, s, min, mi. A clock time (m:ss) shows min. A list of mixed units shows the unit on each row.
- Coach caveats and contingencies go under More or in Rules.

## 8. Review checks
Besides the principles' questions (`DESIGN.md` §7), a review of a rendered change answers:
- Is any colour, size or radius not a token, or any state drawn outside `Mark`?
- Is every state it shows already in §2?
