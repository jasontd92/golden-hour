# Design manifesto

How Golden Hour looks and behaves. Owned by the athlete: changes come only through a pull request held with `ceo-review`. Agents follow it and may propose edits; they never change it on their own.

## 1. Visual first; text is the last resort
When a problem is being solved with words, second-guess it. A layout, state, number, mark, color or interaction usually says it better.
- Status is a mark, not a sentence: a hard day is a dot, a done block is a filled dot, a location is an icon.
- Comparison is spatial: a calendar, a bar, a position on a line, not a paragraph of dates.
- Where text stays, every word earns its place. "9 months ago", not a full date; the date is one tap away.
- Prose in the plan is the coach's voice (why, pacing cues), not rules, caveats or contingencies.

## 2. Progressive disclosure: what matters now, no more, no less
- One thing at a time; details on tap. The first view of anything answers "what do I do now?"
- Show a control only when it can be used: Start when there is a session, the offline mark only when offline, a location only when it is not the usual one.
- Defaults are invisible. Home is the default location, so a home day shows nothing; only exceptions get a mark.
- Each layer down adds detail the layer above summarized. Nothing appears at two layers in different words.
- Avoid the dense, verbose screen. If a screen needs a scroll to find the action, it shows too much.

## 3. Plan ahead with direct manipulation
- What a human sets in advance (where they will be, days off) is set on the calendar itself: tap or drag across days, pick from a short palette. No forms, no free text.
- The human sets facts (where, when). The coach decides training. The UI never asks the human to edit a workout to fit a trip.
- A change the coach has not yet acted on is visible as pending on the affected days, and resolves in place when the coach rewrites them.

## 4. Device roles
- **Phone** is for today and this week: train, log, glance ahead. Thumb reach, one column.
- **Desktop** is for the month and beyond: plan locations, review the block, look at progress. It can show more at once, but each region still follows rule 2.

## 5. System
- Tokens live in `src/lib/ui/tokens.css` (dark only): glass surfaces, accent for action and hard effort, Geist for text, Geist Mono for numbers.
- Numbers (loads, reps, paces, times) are set in mono and are the largest thing in their row.
- Motion: press `scale(0.97)` at 140 ms; state changes under 250 ms, ease-out; none on high-frequency actions; respect `prefers-reduced-motion`.
- Touch: safe-area insets, 16 px inputs, hover only on fine pointers.

## Checking a design against this
Before shipping a screen, answer each in one line:
1. What text could be a mark, layout or number instead?
2. What is shown that is not needed for the next action?
3. Is every default hidden, and every exception visible?
4. Does anything appear twice at different layers?
