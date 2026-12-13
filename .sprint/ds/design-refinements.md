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
