# WS0 — Sprint exemption for tests

## Scope
Lift the oracle-only rule for tests for this sprint only, in a way that is visible in history and removed at sprint close. The CEO authorised it (tracker §2).

## Design
- New file `.sprint/ds/exemption.json`: `{ "trailer": "Design-sprint: ds-2026-12", "until": "2027-01-31", "reason": "<CEO quote>" }`.
- `scripts/provenance.ts`: a commit whose message has the exact trailer line passes the test-path check while the exemption file exists **in the commit's tree** (read it with `git show <sha>:.sprint/ds/exemption.json`) and `until` has not passed. `*.local.spec.ts` stays forbidden. The `Verified-by: oracle` trailer stays oracle-only.
- `scripts/hooks/guard.ts`: `judgeCommit` allows test paths when the message carries the trailer and the exemption is active in the working tree. All other guard behaviour is unchanged, including the merge guard.
- Both read the exemption through one shared helper, so removing the file restores the old rule everywhere.
- `pnpm ledger` must still count these commits; add the trailer as a recognised provenance in whatever reports provenance, if it reports any.

## Acceptance criteria
1. A commit with the trailer that changes `e2e/today.e2e.ts` passes `node scripts/provenance.ts <range>` while the exemption file exists, and fails once the file is deleted.
2. The same commit without the trailer fails.
3. A commit staging a `*.local.spec.ts` file is refused with or without the trailer.
4. An expired `until` (set it to yesterday in a scratch commit) restores refusal.
5. The guard refuses `git commit` of a test path without the trailer and allows it with the trailer, when fed hook input on stdin.
6. Unit tests in `scripts/provenance.spec.ts` and the guard's spec cover 1–5. These tests are this chunk's own and carry the trailer.

## Files
`scripts/provenance.ts`, `scripts/hooks/guard.ts`, a small shared module for reading the exemption, their specs, `.sprint/ds/exemption.json`. Note: `.sprint/**` is docs-only for CI path filters, but the PR also touches `scripts/`, so CI runs.

## Risks
- Turning the guard off by accident. Criteria 2–5 prove it is not.
- Forgetting to restore. WS-close deletes the file and checks criterion 1's "fails" half on `main`.
