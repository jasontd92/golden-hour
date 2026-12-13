# DESIGN.md refinements — candidates

Found during the sprint. Each one sharpens a rule; none relaxes one. Proposed together in a `ceo-review` PR at sprint close.

| # | Found in | DESIGN.md section | Today it says | Proposed | Why |
|---|---|---|---|---|---|
| 1 | Stage 0 | §3 rules | "Phone tabs and desktop nav use identical labels." | "Destinations both devices have use identical labels. Desktop has no Today tab: Today is Plan's default selection." | The destinations table already puts Today inside Plan on desktop; the rule contradicted it. |
| 2 | Stage 0 | §4 Day | done = "session saved" | (pending WS6) | Code defines done as every planned set logged; the two must agree. |
| 3 | WS1 | §6 Type | `16 px inputs` as a bullet | Add `--type-input` (16) as a row in the type table. | It is a named token like the others. |
| 4 | WS1 | §6 Spacing | "a 4 px grid (4, 8, …)" | Name the tokens (`--space-N`, N = px ÷ 4) and state that off-grid spacing is a defect; extend the token check to padding/margin/gap once the sweep is done. | 75 off-grid literals remain with no rule either way. |
| 5 | WS1 | §6 Radius | "A radius never exceeds half its shape's height." | "…except `--radius-pill`, which is the full-round shape." | Pills exceed half the height by definition. |
| 6 | WS1 | §5 Colour | (no backdrop role) | Add `--scrim`: the modal backdrop, nothing else. | A surface role with one meaning, now a token. |
| 7 | WS1 verify | §6 Type | "Numbers … are the largest thing in their row." | Add: "A trailing number in a row is at least the row label's size (`--type-body` by default)." | ProgressDesk had a 15 px number beside a 17 px label; the rule set no token. |
| 8 | WS1 verify | §5 Colour | "never only colour" | Add: "Under protan simulation `--accent` approaches `--text-primary`; the today outline and the running timer also differ by shape or position." | Makes the shape rule concrete for the accent's two hardest cases. |
| 9 | WS2 | §7 Mark | kind list includes `today` | "Today is an outline a container applies (`.mark-today`), not a Mark kind." | Matches §4's "outline on the date". |
| 10 | WS2 | §7 Button | primary / secondary / quiet | State that an emphasised non-primary action is `secondary`; there is no accent-text variant. | DayActions had several accent-text actions on one screen. |
| 11 | WS2 | §7 Screen header | title-1 / nested title-2 | Name a `detail` size (h1 at title-2) for long pushed-screen titles, or require title-1. | Rules' long title. |
| 12 | WS2 | §7 Row | rows only | Say whether `<dl>` fact lists (WeekSummary) are Rows. | Left undecided. |
| 13 | WS2 verify | §1.6, §5 | "At most one accent-filled button" | "A selected segment is not a button; it does not count against the one primary." | A sheet with a selected span + Done shows two accent fills. |
| 14 | WS2 verify | §7 Disclosure | (silent) | "The chevron sits at the right edge of the summary." | Two positions were in use. |
| 15 | WS2 verify | §5 | "the selected choice" | Say whether a selected list row (desktop Progress) is glass or accent. | Desktop list uses glass; Segmented uses accent. |
| 16 | WS5 | §7 Mark | kind list | Add `sync` (muted; `--attention` when failed). | It is now a Mark kind. |
| 17 | WS5 | §6 / §8 | metric rest timer; "running timer is the largest thing" | "While rest runs, the logged value steps down below the timer." | The hero logged load outranked the metric timer. |
| 18 | WS5 | §3 Session | "Finish is always at the top right" | "Before Save on the session step Finish is shown but unavailable; after Save it returns to Today." | Behaviour before Save was undefined. |
| 19 | WS5 | §4 Sync | "Failed" | "Failed = sets waiting that cannot leave the device (no token, or the token refused)." | Whether a missing token counts was undefined. |
| 20 | WS5 verify | §3 Session / §1.3 | "Exit … top-left back; Finish … top right" | "Session-mode headers carry a kicker (`<weekday> · <session>`) above the step title; Finish is quiet; the step's primary sits in the bottom third." | The session name vanished; the post-save primary was a small top-right link (§8 Reach). |
| 21 | WS4 | §3/§8, §7 Screen header | "primary in the bottom third"; header meta = minutes, status | "The day's state lives in the header meta line as Mark + §4 word; its primary is docked in the phone's bottom third; quiet secondaries sit under the header." | The spec read the two rules as conflicting. |
| 22 | WS4 | §3 table, §4 | Today holds "the record's open items" | "Today shows open items as a strip of the last 7 days' marks, hidden when nothing is open." | Makes the shipped form canon. |
| 23 | WS4 | §7 Sheet | "Its title asks the sheet's question" | "Every step's title is a question (e.g. 'Sick, for how long?')." | Covers follow-up steps. |
| 24 | WS4 verify | §3 table (Desktop), §4 | "desktop does not need a start button" (CEO) | "Desktop offers no Start or Continue for today: today is trained on the phone. Past days keep Log it / Continue, which fix the record." | The same in-progress state showed Continue on a past day and nothing today; the reason should be written down. |
| 25 | WS4 verify | §4 Day | (silent) | "Days before the plan starts carry no mark and are announced as outside the plan, not as Rest." | The strip told assistive tech that pre-plan days were rest days. |
| 26 | WS5b | §7 Button | disabled primary only | "A disabled quiet button is dimmed (no fill to swap) and says why when the reason is not obvious." | Disabled and enabled Finish looked identical once both were muted. |
| 27 | WS5b verify | §1.2 vs §1.8 | "unavailable action is absent rather than dimmed" / "keeps its position … even while briefly unavailable" | "A control that exists for the whole of a mode (§1.8) stays and is dimmed while unavailable; anything else that cannot apply is absent (§1.2)." | The two principles collide on Session's Finish; state the precedence. |
| 28 | WS8 | §9 | "Every number that has a unit shows it" | "A clock time (m:ss) shows min." | Unclear whether 4:43 needed a unit. |
| 29 | WS8 | §4 / §7 | (no trend component) | Add Trend: sparkline, up = better, latest point dotted, text alternative names the direction; a chart, not a state mark. | So later screens reuse it rather than invent arrows or colour. |
| 30 | WS8 | §9 | relative time for the recent past | "A value with no known date shows 'Undated' where its recency would be." | Most lift bests have no date. |
| 31 | WS8 verify | §7 Row | "Rows that navigate show a chevron on phone" | "On desktop, a Row that leaves the page (vs selecting into the pane) also shows a chevron." | Desktop All rows looked like pane-select rows. |
| 32 | WS3 | §3 rules (back) | "a back control at its top left that returns to where it came from" | "…a chevron followed by the name of the screen it returns to. Opened from outside the app, it returns to its parent tab." | Names the target (principle 3) and defines cold loads. |
| 33 | WS3 | §3 rules (search) | "Search sits in the same place on every screen" | "…a fixed slot: top right of the phone header bar; the end of the desktop nav bar." | States where "the same place" is. |
| 34 | WS3 | §3 table (Sync) | "pushed from the sync mark" | "Its parent tab is the tab it was opened from." | The glyph can appear on any screen. |
| 35 | WS3 verify | §3 rules | parent tab of a pushed screen | "The highlighted tab is where the destination lives (Day, Rules → Plan); the back label is where you came from. Sync, which belongs to no tab, highlights the tab it was opened from." | A screen can highlight Plan while back reads "‹ Today"; say that this is intended. |
| 36 | WS3 verify | §1.11 vs §4 Sync | "Every destination is reachable"; synced shows nothing | "Sync has a quiet permanent entry outside the header (where WS10 puts it); the header glyph appears only when not synced." | With nothing pending Sync had no entry at all. |
| 37 | WS9 | §7 | (no input component) | Add "Input field": caption label above, unit after the value, glass fill, `--border-glass`, `--radius-md`, `--attention` border when invalid, reason on the primary's reserved line. | Score, run, sync token and search inputs were each styled ad hoc. |
| 38 | WS10 | §3 table | destination "Rules" | Name it once: either the destination is "Coming back" everywhere, or the page and link read "Rules". | The page and time-off link say "Coming back"; Plan's entry and desktop nav say "Rules". |
| 39 | WS10 | §4 Sync | "one sync glyph in the current screen's header" | "…in the layout's top slot on phone and the nav's end on desktop." | Most screen headers have no trailing slot. |
| 40 | WS9 verify | §1.9 vs §7 Button | errors "beside the thing that failed"; disabled primary "says why" | Either: "In Session mode a field's error shows on the primary's reserved reason line, with the field bordered in `--attention`", or require the message beside the field. | "Fix the score/distance/duration" all use the reason line above Save. |
