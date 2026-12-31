# Design principles

What Golden Hour's design must always do, whatever it looks like. Owned by the athlete: changes come only through a pull request held with `ceo-review`, which the athlete merges. Agents follow it and may propose edits; they never change it on their own, and the guard hook refuses an agent's merge of a pull request that touches it.

How the app currently meets these principles (destinations, states, tokens, components) is in `DESIGN-SYSTEM.md`. That file is the current best answer, not a canon. Where the two disagree, this file wins and the system is the bug.

Golden Hour has one user: an athlete following a 13-week plan, who trains with sweaty hands and a phone at arm's length, and plans at a desk. Every rule below serves one of three jobs:
- **Train:** know what to do now, do it, log it, without reading.
- **Keep the record honest:** see at a glance what is done, partial, missed, off or still to come, and fix it in place.
- **See the arc:** where this week sits in the block, and whether the numbers are moving.

## 1. Principles
Each principle is a question a reviewer asks of every screen. The sources are Nielsen's heuristics, Apple's HIG and Laws of UX, adapted to this app.

1. **Status is visible, not inferred.** Every day, block, set and sync state can be read from the screen without opening anything or remembering anything. *Does any state need a tap or memory to know?*
2. **A control's look matches its task's state.** Done looks done; pending looks pending; an unavailable action is absent rather than dimmed. The one exception is principle 8: a control that exists for the whole of a mode stays where it is and is dimmed while it is unavailable. *Could a finished thing be mistaken for an open one?*
3. **You are here, always.** Every screen shows where it sits in time (day, week of 13, phase) and in the app (an active tab or a back target). A screen opened by its address shows that view from the first frame, never another view first. *Can the user name the screen and the date from a screenshot?*
4. **Visual first; words are the last resort.** A layout, mark, number or position usually says it better than a sentence; comparison is spatial (a calendar, a bar, a line), not a paragraph of dates. But a mark must be learnable: it comes from the system's state vocabulary, means the same thing on every screen, and has a text alternative for assistive tech. *What text could be a mark, number or layout instead, and is every mark already in the vocabulary?*
5. **What matters now, no more, no less.** The first view answers "what do I do now?" Detail is one tap away, and each layer down adds detail the layer above summarised. Nothing appears at two layers in different words. *If the action needs a scroll to find, the screen shows too much.*
6. **One primary action per screen.** At most one accent-filled button is visible. A selected segment is a choice, not a button, and does not count. Secondary actions are quiet, and everything else lives one tap down. *Is there more than one obvious next step?*
7. **Defaults are invisible; exceptions are marked.** Home is the default location, so a home day shows nothing; a planned future day shows no status. Only exceptions get a mark. *Is any default state taking up a mark or a word?*
8. **Stable places for stable things.** A control that exists for the whole of a mode keeps its position for the whole of that mode, even while it is briefly unavailable. Controls that cannot apply in a context are not rendered at all. *Does anything jump, appear or vanish between steps of the same flow?*
9. **Feedback in place, at once.** A tap answers within 100 ms in the control itself, and a write shows its result where it was made. Errors say what happened and what to do next, beside the thing that failed. Prefer undo to confirm dialogs. *After every tap, is the new state visible without looking elsewhere?*
10. **The plan's words and the app's fields agree.** If coach text asks the athlete to log something, the app has a field for it, or the text does not ask. *Does any instruction ask for input the screen cannot take?*
11. **Every destination is reachable, on every device.** A screen with no path to it does not exist. Phone and desktop reach the same destinations under the same names; the desktop shows more at once, not different places. *Can each destination be reached in three taps or fewer from launch?*
12. **The app keeps the athlete's pace.** Training has an order: get ready, work, record, rest. The app follows it, so nothing is asked before the athlete can know the answer, a sequence once started runs to its end without a tap between its parts, and a sound says only what is true at that moment. *From the end of one set to the start of the next, what must the athlete touch, answer or wait for, and does the work itself need it?*

## 2. Plan ahead with direct manipulation
- What the athlete sets in advance (where they will be, days off) is set on the calendar itself: tap or drag across days, then pick from a short palette. No forms, no free text.
- The athlete sets facts (where, when). The coach decides training. The UI never asks the athlete to edit a workout to fit a trip.
- A change the coach has not yet acted on shows as pending on the affected days, and resolves in place when the coach rewrites them.

## 3. Device roles
These are what each device is best at, not limits: today can be trained and logged on either.

- **Phone** is for today and this week: train, log, glance a week ahead or back. Thumb reach, one column, the primary action within the thumb's reach.
- **Desktop** is for the block and beyond: plan, review, fix the record, and see progress. It may compose several destinations on one screen, but each region still follows principle 5.

## 4. Colour carries one meaning
- Each colour means exactly one thing, and never only colour: every coloured meaning also has a shape, position or text.
- Text meets 4.5:1 contrast against its background. Marks and control boundaries meet 3:1 (WCAG 1.4.11).

## 5. Touch, motion and access
- Every target is at least 44 × 44 pt. A row of choices wraps rather than shrinking below that.
- Rare or destructive actions never sit next to the primary action.
- No information is hover-only, and every tooltip has a tap equivalent.
- Motion is brief and respects `prefers-reduced-motion`.
- On desktop, every action is reachable from the keyboard, and Escape closes the topmost layer.

## 6. Words
Where text stays, every word earns its place.
- Buttons are verbs. A status word names one state and means it everywhere.
- The same action keeps the same verb in every context.
- Every number that has a unit shows it.
- Prose in the plan is the coach's voice (why, pacing cues), not rules, caveats or contingencies. Those go one layer down.
- No sentence lists what a mark could show ("Sat, Mon, Tue not logged").

## 7. Reviewing a design
Every PR that changes what is rendered:
1. Attaches screenshots at 390 × 844, 1024 × 768 and 1440 × 900 of each screen it touches, in each state it touches.
2. Walks the flow, not just the screen: a real planned session, from the step before to the step after, through every set and rest between, and the way back. The pull request shows the walk as a list: each tap, each wait and each sound. Every tap or wait the training itself does not need is a finding.
3. Answers each principle's question in one line, and says whether the change follows `DESIGN-SYSTEM.md` or changes it. A change to the system names the principle it serves better.
4. Grades each finding **Critical** (blocks one of the three jobs), **High** (misleads about state), **Medium** (friction or inconsistency) or **Low** (polish), and either fixes it or records why it waits.
5. Leaves to the athlete what only a person can judge, such as how a sound or a vibration feels. The pull request carries a sample of it, and a number standing in for it (a peak, a level) is not proof.

Where a rule can be a check, it becomes one: a token, a type, a lint rule or an e2e assertion. These files are the fallback for what cannot.
