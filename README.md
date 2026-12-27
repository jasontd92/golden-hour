# Golden Hour

A phone-first, installable training app for one athlete. The methodology behind it lives in `team/`, `profiles/` and `prompts/`; the training history lives in `data/`.

```sh
pnpm install
pnpm dev        # local app
pnpm check      # the full gate: types, lint, policy, unit tests
pnpm test:e2e   # mobile WebKit and Chromium
pnpm ledger     # per check: what it caught, what it cost, what got past it
```

**Verification ledger.** Every check here has to earn its cost. `pnpm ledger` combines CI history from GitHub with `verification/runs/` (local and agent checks: mutation testing, sync proof, local e2e, oracle sessions, reviews, guard-hook blocks) and `verification/escapes/` (mistakes found after merge, charged to the check that should have caught them). The rules for who writes tests and how runs and escapes are recorded are in `AGENTS.md`.

## Head coach

One model call writes each training week; the six coach profiles in `profiles/` are its methodology, each owning one domain (see `prompts/head-coach.md`). Weeks are typed `PlanSession` JSON in `head-coach/weeks/`.

```sh
pnpm head-coach write --week 2                     # write a week (Opus, about $0.75)
pnpm head-coach revise --week 2 --note "missed Mon-Tue, hotel gym Wed-Thu"   # rewrite from the change on (about $0.60)
pnpm head-coach:judge head-coach/weeks/week-02.json      # temperament judge: fidelity, challenge, purpose, coherence, voice (Sonnet)
pnpm head-coach:recall                             # do the profiles still state their doses? (Haiku, about $0.03)
```

Every night the `coach-tick` workflow does this unattended when the plan and the athlete's record diverge. Its commit goes to a `coach/candidate-*` branch, passes full CI there, and only then becomes `main`; a refused one is logged as failed and keeps its branch. What stops it, and what it must prove, is in `AGENTS.md`, "Unattended paths".

Set where you will be in the app; each pull copies it to `head-coach/locations.json` and drops any single place the app no longer has. Only a list of places for the coach to choose from is written there by hand. Each location's equipment is `src/lib/domain/locations.ts`, and a week that uses equipment its location lacks is rejected. A week in `head-coach/weeks/` replaces that week of the generated plan in the app. Facts that change (benchmarks, recent training) live in `team/head-coach/current.md`; the athlete brief is `team/athlete.md`. Each run prints the week's dose (hard minutes, PR sets, run miles, hedge count) from `scripts/head-coach/dose.ts`.
