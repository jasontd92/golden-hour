# Agents in this repo

The agent that implements a change does not write, choose or weaken the tests that judge it.

## Roles
- **Implementer.** Writes code. May check its own work as much as it likes, but only in `*.local.spec.ts` and `*.local.e2e.ts` files, which git ignores. Its own checks are never committed and never the final word.
- **Oracle.** A separate session: `pnpm oracle "<brief>"`, which runs `.claude/agents/oracle.md` with `ROLE=oracle`. Gets the athlete's own words and the job to be done, not a tour of the code or a list of the mechanics chosen, which it would only confirm. Writes the committed tests, named for the claim each proves, in commits with the trailer `Verified-by: oracle`.
- **Verifier / reviewer.** Fresh, after the implementation. Runs the tests and judges the gaps. Never the implementer.

## Enforced
- The `.claude/settings.json` hook refuses a commit that stages tests (`*.spec.ts`, `*.e2e.ts`) outside the oracle session. It also refuses `gh pr merge` unless every check is green, and any push to `main`. It reads the commands a line would run, in the directory they run in, so text that only mentions one is left alone.
- CI's "tests come from the oracle" step fails a PR whose non-merge commits change tests without the oracle trailer.

## What needs an oracle (for briefs and PR review)
- **Behaviour change:** yes, even a short pass. "Existing test X already covers this" is a valid prescription, but the oracle makes it.
- **Tests or verification tooling:** yes.
- **Docs, data, dependency bumps, or a refactor that leaves every test unchanged:** no. The unchanged suite is the proof.

- **Anything that acts unattended** (see below): the brief also asks for the two proofs, composed across the real steps and exhaustive within stated bounds, not one function at a time.

**Held with `ceo-review`, for the athlete to merge:** a PR that changes `DESIGN.md`, or what the checks are allowed to let through: the guard hook, `scripts/provenance.ts`, `.github/`, or main's ruleset. Accepting an escape is held too (below). Nothing else is, test changes included, so a hold means a decision only the athlete can make.

A reviewer flags a behaviour change that skipped the oracle, and tests that would pass on a plausible wrong implementation.

## Every check must earn its cost
`pnpm ledger` reports, per check, what it caught, what it cost and what got past it. A check that keeps catching nothing real, at real cost, is a candidate for removal, including the oracle and the reviewers.
- **CI checks** need nothing stored: the report reads their history from GitHub and counts one catch per run of failing commits ended by a passing one.
- **Local and agent checks** leave nothing behind unless they record a run in `verification/runs/`. `pnpm mutate`, `pnpm proof:sync`, `pnpm e2e:local` and `pnpm oracle` do it automatically, and the guard hook records each block. After any other agent verification (`/code-review`, Codex, a verifier), record it: `pnpm ledger agent <name> --tokens N [--caught N] [--usd X] [--minutes M] [--pr N] [--detail "..."]`, where `--caught` counts only findings that led to a fix commit, so the evidence is the fix, not the agent's own grading.
- **The oracle's catches** are the implementation faults its committed tests fail on. It ends with a `FAULT:` line for each, and `pnpm oracle` records them; a test that fails has to be fixed before CI lets the PR merge, so each one is a catch by the same standard.
- **Escapes:** every mistake found after merge (on main, by the canary, or by you) gets `pnpm ledger escape "<what>" --found-by <who> --should-have-caught <check> --on <unattended path|none> [--introduced-in <pr>]`. Escapes are the outcome that matters.
- **An escape is open until it is closed.** `pnpm ledger close <file> --fixed-by "<PR, and the test that proves it>"` goes in the pull request with the fix. An open one on an unattended path holds that path: its workflow won't publish, and CI fails a pull request that changes the path's files and leaves it open. Without `--on` it holds every path. Only the athlete decides to live with a defect: a pull request that accepts one (`--accepted`), or deletes or re-files an open one, is held with `ceo-review`.
- Commit the new files under `verification/` with the PR they belong to.

## Unattended paths
`verification/unattended.json` lists everything that acts with nobody watching: what it does, how bad its worst mistake is, what it can reach, and its proofs. `pnpm check` fails when a workflow runs on a schedule or event and can write or use secrets without being listed, and when a listed one's triggers, writes or secrets change. Either one means **judge the risk again**: cheap checks that were enough while a person read the result are not enough once nobody does.

Anything that writes unattended has two proofs, named in the list and written by the oracle:
- **Closure:** whatever it writes or keeps, the app can load.
- **Satisfiable:** whatever it is asked for has at least one valid answer.

Evals judge whether an answer is good. These prove that a valid one exists and is accepted, so they need no model.

Its commits pass full CI before they reach `main`, as everyone's do. What counts as publishable has one definition (`servePlan`), used by the app, the writer's own retry and the evals. Dispatching `coach-tick` from a branch with dry-run off is a rehearsal: everything but the publish.

## Comments
Write a comment only for what a careful reader could not learn from the code right beside it: an outside constraint, a platform bug, a rejected option that looks better than it is. The `why:` prefix marks such a comment; it does not justify one. First try a better name, type or test. Never restate the code, tell its history or explain the change: that belongs in the commit.

## Coach sign-off
Plan text is signed by its coaches at its exact rendered text and frozen; `pnpm check` fails on unsigned text. The process and every `pnpm coach` command: `team/protocol.md`, "After approval".

## Design
- `DESIGN.md` holds the design principles. They change only through a pull request held with `ceo-review`, which the athlete merges.
- `DESIGN-SYSTEM.md` is how the app currently meets them: the current best answer, not a canon. Agents manage it under `DESIGN.md`: a change to it names the principle it serves, and agents merge it like any other change.
- `DESIGN-SYSTEM.md` loads when you open a component, `src/lib/ui/` or an e2e test (`.claude/rules/design-system.md`). Read it before planning or reviewing a rendered change without opening one.
- Agents follow both. They may propose edits to `DESIGN.md`; the guard hook refuses an agent's merge of a pull request that touches it (and any merge through `gh api`), so the athlete merges those on GitHub.
