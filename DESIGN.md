# Design system

How Golden Hour looks and behaves. Owned by the athlete: changes come only through a pull request held with `ceo-review`. Agents follow it and may propose edits; they never change it on their own. Where this file and a screen disagree, the screen is the bug.

Golden Hour has one user: an athlete following a 13-week plan, who trains with sweaty hands and a phone at arm's length, and plans at a desk. Every rule below serves one of three jobs:
- **Train:** know what to do now, do it, log it, without reading.
- **Keep the record honest:** see at a glance what is done, partial, missed, off or still to come, and fix it in place.
- **See the arc:** where this week sits in the block, and whether the numbers are moving.

## 1. Principles
Each principle is a question a reviewer asks of every screen. The sources are Nielsen's heuristics, Apple's HIG and Laws of UX, adapted to this app.

1. **Status is visible, not inferred.** Every day, block, set and sync state can be read from the screen without opening anything or remembering anything. *Does any state need a tap or memory to know?*
2. **A control's look matches its task's state.** Done looks done; pending looks pending; an unavailable action is absent rather than dimmed. The one exception is principle 8: a control that exists for the whole of a mode stays where it is and is dimmed while it is unavailable. *Could a finished thing be mistaken for an open one?*
3. **You are here, always.** Every screen shows where it sits in time (day, week of 13, phase) and in the app (an active tab or a back target). A screen opened by its address shows that view from the first frame, never another view first. *Can the user name the screen and the date from a screenshot?*
4. **Visual first; words are the last resort.** A layout, mark, number or position usually says it better than a sentence; comparison is spatial (a calendar, a bar, a line), not a paragraph of dates. But a mark must be learnable: it comes from the vocabulary in §4, means the same thing on every screen, and has a text alternative for assistive tech. *What text could be a mark, number or layout instead, and is every mark already in §4?*
5. **What matters now, no more, no less.** The first view answers "what do I do now?" Detail is one tap away, and each layer down adds detail the layer above summarised. Nothing appears at two layers in different words. *If the action needs a scroll to find, the screen shows too much.*
6. **One primary action per screen.** At most one accent-filled button is visible. A selected segment is a choice, not a button, and does not count. Secondary actions are quiet, and everything else lives one tap down. *Is there more than one obvious next step?*
7. **Defaults are invisible; exceptions are marked.** Home is the default location, so a home day shows nothing; a planned future day shows no status. Only exceptions get a mark. *Is any default state taking up a mark or a word?*
8. **Stable places for stable things.** A control that exists for the whole of a mode keeps its position for the whole of that mode, even while it is briefly unavailable. Controls that cannot apply in a context are not rendered at all. *Does anything jump, appear or vanish between steps of the same flow?*
9. **Feedback in place, at once.** A tap answers within 100 ms in the control itself, and a write shows its result where it was made. Errors say what happened and what to do next, beside the thing that failed. Prefer undo to confirm dialogs. *After every tap, is the new state visible without looking elsewhere?*
10. **The plan's words and the app's fields agree.** If coach text asks the athlete to log something, the app has a field for it, or the text does not ask. *Does any instruction ask for input the screen cannot take?*
11. **Every destination is reachable, on every device.** A screen with no path to it does not exist. Phone and desktop reach the same destinations under the same names; the desktop shows more at once, not different places. *Can each destination be reached in three taps or fewer from launch?*

## 2. Plan ahead with direct manipulation
- What the athlete sets in advance (where they will be, days off) is set on the calendar itself: tap or drag across days, then pick from a short palette. No forms, no free text.
- The athlete sets facts (where, when). The coach decides training. The UI never asks the athlete to edit a workout to fit a trip.
- A change the coach has not yet acted on shows as pending on the affected days, and resolves in place when the coach rewrites them.

## 3. Device roles and information architecture
- **Phone** is for today and this week: train, log, glance a week ahead or back. Thumb reach, one column, the primary action in the bottom third.
- **Desktop** (1024 px and up) is for the block and beyond: plan, review, fix the record, and see progress. It may compose several destinations on one screen, but each region still follows principle 5.
- **Between 768 and 1023 px** the app uses the phone layout centred in a 430 px column. This is deliberate.

| Destination | Phone | Desktop | Holds |
|---|---|---|---|
| **Today** | tab | the plan pane's default selection | today's session or the next one; the record's open items, as a strip of the last 7 days' marks (hidden when nothing is open) |
| **Plan** | tab (week view; `‹ Week N-1 · This week · Week N+1 ›` under the header, URL `/week?w=N`) | tab (13-week grid and pane) | days, weeks, phases, time off, locations |
| **Progress** | tab | tab | benchmarks, lifts, history, charts |
| **Day** | pushed from Plan or search | pane selection | one session, its log, its day actions |
| **Session** (logging) | full-screen mode | the same mode in a centred phone column, for past days only | the guided log flow |
| **Rules** | pushed, linked from every time-off state and from Plan | same | return rules |
| **Sync** | pushed from the sync mark, or the quiet Sync link on Plan | same | token and pending count |

Rules:
- The same destination has the same name everywhere. Destinations both devices have use identical labels. Desktop has no Today tab: Today is Plan's default selection.
- Desktop offers no Start or Continue for today: today is trained on the phone. Past days keep Log it and Continue, which fix the record.
- A pushed screen has a back control at its top left: a chevron followed by the name of the screen it returns to. It returns to where it came from; opened from outside the app, it returns to its parent tab.
- The highlighted tab on a pushed screen is where the destination lives (Day and Rules → Plan; Progress detail → Progress). The back label says where you came from, so the two may differ. Sync belongs to no tab and highlights the tab it was opened from.
- The active tab is marked by more than font weight: an indicator, or a filled icon.
- **Session is a mode.** It has no tab bar. Exit is always the top-left back control, and Finish is always at the top right, quiet, from the first set to the saved screen. Before Save on the session step Finish is shown but unavailable; after Save it returns to Today. Every step's header carries a kicker (`<weekday> · <session>`) above the step title, and the step's primary sits in the bottom third.
- Search sits in one fixed slot on every screen that offers it, shown as a field with a magnifier icon, not as a bare word: top right of the phone's top bar, and the end of the desktop nav bar. On desktop the nav bar spans the full width on every page; only page content may use the centred column.

## 4. State vocabulary
Every screen that shows a day, block, set or sync state uses this table. A new state gets a row here before it gets a pixel. Labels are for assistive tech and tooltips; marks are what is drawn.

### Day
| State | Meaning | Mark | Primary action | Secondary |
|---|---|---|---|---|
| planned | future session | none (default) | — | Time off |
| today | today's session, not started | `--accent` outline on the date | Start | Time off |
| in progress | any set logged and no session save, on any date | partial ring | Continue | Mark done, per block (no Time off or Add activity) |
| done | session saved, on any date; blocks left unlogged show `n/total` | check | Review | Add note |
| not logged | past session with no record | hollow ring in `--text-primary` | Log it | Time off |
| off | time off recorded (sick, hurt, travel, other, unavailable) | reason glyph, muted | I'm back (when open-ended) | Change, Rules |
| away | not at the home location | location glyph | — | Change |
| rest | no session planned | the word "Rest", muted | — | Add activity |
| holiday | named calendar day | the holiday name, muted | per underlying state | — |
| before the plan | a day before week 1 | none; announced as "Before the plan", never as Rest | — | — |

There is no separate "partly done" state: a session is done once saved, and in progress until then.

The day's state lives in the screen header's meta line as its Mark plus its word from this table. On phone the state's primary action is docked in the bottom third; quiet secondaries sit under the header.

The same action keeps the same verb in every context. The time-off entry is "Time off" on past, present and future days; "Missed", "Sick" and the rest are reasons inside the sheet.

### Block and set
- Block: minutes by default, `n/total` while partial, a check when complete.
- Sets: one dot per set, hollow to do, filled done. The current set is the next hollow dot.
- Effort: a hard session or block carries the effort dot in `--effort`. It never shares a colour with done, today or action.
- Data quality: a conflict between sources is a small hollow ring with a tooltip and a text alternative ("Sources disagree").

### Sync
- Synced: nothing (default).
- Pending or offline: one sync glyph, muted, linking to Sync: in the layout's top slot on phone and at the end of the nav bar on desktop. It never displaces the title.
- Failed: sets are waiting that cannot leave the device (no token, or the token was refused). The same glyph in `--attention`, and Sync says in one line what to do.
- Sync also has a quiet permanent link on Plan, so it is reachable when nothing is waiting.

## 5. Colour
Colour carries meaning, so each colour means exactly one thing, and never only colour: every coloured meaning also has a shape or text.

| Token | One meaning | Used for |
|---|---|---|
| `--accent` | **act, or now** | the primary button, the selected choice, the today outline, a running timer |
| `--effort` | **hard** | the hard-day and hard-block dot, nothing else |
| `--attention` | **needs you** | a failed sync, an invalid field |
| `--text-primary` | content | titles, values, the done and not-logged marks |
| `--text-muted` | secondary content | labels, metadata, quiet actions |
| `--bg-glass`, `--border-glass` | surfaces | rows, chips, sheets, inputs |
| `--scrim` | backdrop | behind a modal sheet or dialog, nothing else |

- Text meets 4.5:1 contrast against its background. Marks and control boundaries meet 3:1 (WCAG 1.4.11); a `--bg-glass` swatch does not, so it never carries a state alone.
- Under protan simulation `--accent` approaches `--text-primary`, so the today outline and a running timer also differ by shape or position, never by hue alone.
- No raw colour literals outside `src/lib/ui/tokens.css`.
- Dark only. A light theme would need a token pass first, never per-component overrides.

## 6. Type, space and shape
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

## 7. Components
New UI composes these, and a new variant is a change to this file. Shared components live in `src/lib/ui/`; CSS is not copied between features.

- **Screen header:** kicker (where in time), title, meta line (minutes, the state's Mark and word, last score). It is the same on every screen, and nested panes use title-2. In Session mode the kicker is `<weekday> · <session>` and the title is the step.
- **Row:** leading label, optional marks, trailing value. At least 52 px tall, with a border between rows and a pressed state. Rows that navigate show a chevron on phone. On desktop, a row that leaves the page (rather than selecting into the pane) also shows a chevron. A fact list (`<dl>`, label then value) uses Row's sizes and dividers without a pressed state.
- **Disclosure:** native `<details>`/`<summary>` with a rotating chevron at the right edge of the summary. Used for blocks, Why, More and Rules sections, never for a primary action.
- **Button:** `primary` (accent fill, 56 px tall, one per screen), `secondary` (glass fill), `quiet` (muted text, still a 44 × 44 target). An emphasised action that is not the primary is `secondary`; there is no accent-text variant. A disabled primary is a glass fill with muted text, never a dimmed accent, and says why on a reserved line above it when the reason is not obvious. A disabled quiet button has no fill to swap, so it is dimmed, and says why the same way.
- **Segmented choice:** one component for chart ranges, the time-off span, gear and the effort scale. The selected segment has an accent fill; a planned value is an accent dot.
- **Stepper:** −, value, +. Its buttons are 64 px; the value is metric or hero size.
- **Sheet:** a bottom sheet on phone, a centred dialog on desktop. Its title asks the sheet's question ("Why no session, Tue Dec 8?"), and so does every later step's title ("Sick, for how long?"), close sits top right, and choices save at once with Undo.
- **Mark:** one `Mark` component with `kind` = `hard | done | partial | open | off | away | conflict | sync` (`sync` is muted, `--attention` when failed). It is the only way a state is drawn (§4). Today is not a kind: it is an outline a container applies (`.mark-today`). On a dense grid, marks flow inline before the label and stay with its first word, so the label wraps under them; a number and its unit never split across lines.
- **Trend:** a small sparkline of recent dated results, drawn so up is better, with the latest point dotted and a text alternative that names the direction ("Trending better over the last 5 results"). It is a chart, not a state mark, and is drawn in a fixed column.
- **Input field:** a caption label above, the unit after the value, `--type-input`, glass fill, `--border-glass`, `--radius-md`. When invalid, its border turns `--attention`. In Session mode its error shows on the primary's reserved reason line ("Fix the distance"); elsewhere it shows beside the field.
- **Empty state:** one line saying what will appear here and when. Never a blank region.

## 8. Feedback, motion and touch
- **Press:** `scale(0.97)` at 140 ms on every tappable thing except steppers. Steppers are high frequency, so they change fill instead.
- **State changes:** under 250 ms, ease-out. Disclosures use the existing 200 ms reveal. Respect `prefers-reduced-motion`.
- **Writes:** optimistic. The new state shows at once, and Undo stays in place for as long as that state lasts.
- **Timers:** a running timer is accent and the largest thing on screen; while rest runs, the logged value steps down below it. A finished or overrun timer turns to `--text-primary` or muted.
- **Targets:** 44 × 44 pt minimum in both dimensions. A row of ten choices wraps into two rows of five rather than shrinking below 44.
- **Reach:** the primary action sits in the bottom third on phone. Rare or destructive actions never sit next to the primary action.
- **Platform:** safe-area insets; hover styles only on fine pointers; no information is hover-only, and every tooltip has a tap equivalent.
- **Keyboard (desktop):** every action is reachable; grids move with arrow keys; Escape closes the topmost layer.

## 9. Words
Where text stays, every word earns its place.
- Buttons are verbs: Start, Log it, Save, Undo. Status words come from §4 and nowhere else.
- Relative time for the recent past ("9 months ago"); the exact date is one tap or hover away. A value with no known date shows "Undated" where its recency would be.
- Every number that has a unit shows it (lb, reps, s, min, mi). A clock time (m:ss) shows min. A list of mixed units shows the unit on each row.
- Prose in the plan is the coach's voice (why, pacing cues), not rules, caveats or contingencies. Those go under More or in Rules.
- No sentence lists what a mark could show ("Sat, Mon, Tue not logged").

## 10. Reviewing a design
Every PR that changes what is rendered:
1. Attaches screenshots at 390 × 844, 1024 × 768 and 1440 × 900 of each screen it touches, in each §4 state it touches.
2. Reviews the flow, not just the screen: the step before, the step after, and the way back.
3. Answers each in one line:
   - What text could be a mark, number or layout instead?
   - What is shown that is not needed for the next action?
   - Is every default hidden and every exception marked?
   - Does anything appear twice at different layers?
   - Is any colour, size or radius not a token, or any state drawn outside `Mark`?
   - Does every control keep its place through the flow?
   - Is every destination it touches still reachable on both devices?
4. Grades each finding **Critical** (blocks one of the three jobs), **High** (misleads about state), **Medium** (friction or inconsistency) or **Low** (polish), and either fixes it or records why it waits.

Where a rule can be a check, it becomes one: a token, a type, a lint rule or an e2e assertion. This file is the fallback for what cannot.
