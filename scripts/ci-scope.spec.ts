import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { afterAll, describe, expect, it } from 'vitest';
import { scopeOf } from './ci-scope.ts';
import { fill, fillAll, holds, type Result, type Run, type Scope, type Step, workflowIn } from './fixtures/workflow.ts';

const repo = path.resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(repo, file), 'utf8');
const ci = workflowIn('ci.yml');
const main = 'refs/heads/main';
const sha = '162d86b0000000000000000000000000000000ab';
const push: Run = { ref: main, event: 'push', inputs: {} };
const tick = (event: string): Run => ({ ref: main, event, inputs: { ref: sha } });
const pr: Run = { ref: 'refs/pull/118/merge', event: 'pull_request', inputs: {}, payload: { pull_request: { number: 118, base: { sha: 'base' }, head: { sha: 'head' } } } };

const scratch = mkdtempSync(path.join(tmpdir(), 'ci-scope-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const exec = (command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; input?: string } = {}) =>
	new Promise<{ status: number; stdout: string; stderr: string }>((resolve) => {
		const child = execFile(command, args, { cwd: options.cwd, env: options.env, maxBuffer: 256 * 1024 * 1024 }, (error, stdout, stderr) => resolve({ status: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout, stderr }));
		child.stdin?.on('error', () => {});
		child.stdin?.end(options.input ?? '');
	});

// why: the scope job checks out scripts/ and the root files alone and installs nothing
const sparse = path.join(scratch, 'checkout');
mkdirSync(path.join(sparse, 'scripts'), { recursive: true });
for (const file of ['package.json', ...globSync('scripts/*.ts', { cwd: repo }).filter((name) => !name.endsWith('.spec.ts'))]) cpSync(path.join(repo, file), path.join(sparse, file));

interface Changed {
	filename: string;
	previous_filename?: string;
}
interface GitHub {
	files?: (string | Changed)[];
	labels?: string[];
	// why: shell that answers in place of the listing, with the request's jq filter in $q
	filesShell?: string;
	labelsShell?: string;
}
const { jobs } = ci;
const scopeStep = jobs.scope!.steps!.find((step) => step.id === 'scope')!;
let worlds = 0;
async function decide(run: Run, { files = [], labels = [], filesShell, labelsShell }: GitHub = {}) {
	const dir = path.join(scratch, `gh-${worlds++}`);
	mkdirSync(dir);
	const entries = files.map((file) => (typeof file === 'string' ? { filename: file } : file));
	const pages = Array.from({ length: Math.max(1, Math.ceil(entries.length / 30)) }, (_, i) => entries.slice(i * 30, i * 30 + 30));
	pages.forEach((page, i) => writeFileSync(path.join(dir, `files-${String(i).padStart(3, '0')}.json`), JSON.stringify(page)));
	writeFileSync(path.join(dir, 'labels.json'), JSON.stringify(labels.map((name) => ({ name }))));
	writeFileSync(path.join(dir, 'calls'), '');
	writeFileSync(path.join(dir, 'output'), '');
	// why: gh gives the first 30 files unless told to paginate, and applies the filter to each page
	writeFileSync(
		path.join(dir, 'gh'),
		`#!/bin/bash
[ -n "$GH_TOKEN" ] && [ "$1" = api ] || exit 4
route="$2"; echo "$route" >> "${dir}/calls"; pages="${dir}/files-000.json"
while [ $# -gt 0 ]; do case "$1" in --jq) q="$2"; shift;; --paginate) pages="${dir}/files-*.json";; esac; shift; done
case "$route" in
	repos/jasontd92/golden-hour/pulls/118/files) ${filesShell ?? 'for page in $pages; do jq -r "$q" "$page" || exit 1; done'};;
	repos/jasontd92/golden-hour/issues/118/labels) ${labelsShell ?? `jq -r "$q" "${dir}/labels.json"`};;
	*) exit 1;;
esac
`
	);
	chmodSync(path.join(dir, 'gh'), 0o755);
	// why: GitHub runs a step that names no shell with bash -e and no pipefail
	const { status, stderr } = await exec('bash', [...(scopeStep.shell === 'bash' ? ['-eo', 'pipefail'] : ['-e']), '-c', fill(scopeStep.run, run)], {
		cwd: sparse,
		env: { PATH: `${dir}${path.delimiter}${process.env.PATH}`, GITHUB_REPOSITORY: 'jasontd92/golden-hour', GITHUB_OUTPUT: path.join(dir, 'output'), ...fillAll(jobs.scope!.env, run), ...fillAll(scopeStep.env, run) }
	});
	const outputs = Object.fromEntries(readFileSync(path.join(dir, 'output'), 'utf8').split('\n').filter(Boolean).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
	const outcome: Result = status === 0 ? 'success' : 'failure';
	return { result: outcome, outputs: fillAll(jobs.scope!.outputs, run, { steps: { scope: { outcome, outputs } } }) as Record<string, string>, calls: readFileSync(path.join(dir, 'calls'), 'utf8').split('\n').filter(Boolean), stderr };
}
type Decision = Pick<Awaited<ReturnType<typeof decide>>, 'result' | 'outputs'>;

const needsOf = (name: string) => [jobs[name]!.needs ?? []].flat();
// why: every job that starts is taken to pass, so what is missing here is what the conditions skip
function started(run: Run, scope: Decision): Record<string, Step[]> {
	const done: NonNullable<Scope['needs']> = {};
	const out: Record<string, Step[]> = {};
	const waiting = Object.keys(jobs);
	while (waiting.length > 0) {
		const name = waiting.splice(waiting.findIndex((job) => needsOf(job).every((need) => need in done)), 1)[0]!;
		const needs = Object.fromEntries(needsOf(name).map((need) => [need, done[need]!]));
		const ok = Object.values(needs).every(({ result }) => result === 'success');
		if (!holds(jobs[name]!.if, run, { needs, ok })) {
			done[name] = { result: 'skipped', outputs: {} };
			continue;
		}
		done[name] = name === 'scope' ? scope : { result: 'success', outputs: {} };
		out[name] = jobs[name]!.steps!.filter((step) => holds(step.if, run, { needs, steps: { setup: { outcome: 'success', outputs: {} } } }));
	}
	return out;
}
const commands = (steps: Record<string, Step[]>) => Object.fromEntries(Object.entries(steps).map(([name, list]) => [name, list.flatMap((step) => step.run ?? [])]));
const everything: Decision = { result: 'success', outputs: { app: 'run', tests: 'run', e2e: 'run' } };
const judgingJobs = (steps: Record<string, Step[]>) => Object.keys(steps).filter((name) => name !== 'evidence').sort();

const heavy = ['pnpm typecheck', 'pnpm lint', 'pnpm policy', 'pnpm data:build && git diff --exit-code data/normalized', 'pnpm plan:generate && git diff --exit-code plan', 'pnpm test:unit'];
const all = { app: true, tests: true, e2e: true };

describe('scopeOf: what a change needs', () => {
	const prFiles = JSON.parse(read('scripts/fixtures/e2e-scope/pr-files.json')) as Record<string, string[]>;

	it('real PRs: #33 and #35 need everything, #27 and #28 everything but the browser tests (rules out tying the app jobs to what is rendered)', () => {
		for (const id of ['33', '35']) expect(scopeOf(prFiles[id]!), id).toEqual(all);
		for (const id of ['27', '28']) expect(scopeOf(prFiles[id]!), id).toEqual({ ...all, e2e: false });
	});

	it('an empty list needs everything (rules out reading "no files" as "nothing changed")', () => {
		expect(scopeOf([])).toEqual(all);
	});

	it.each([
		'src/lib/domain/dose.ts',
		'scripts/locations-pull.spec.ts',
		'scripts/fixtures/coach-tick/records-2026-12-17.json',
		'e2e/today.e2e.ts',
		'lint/rules.spec.ts',
		'evals/round.json',
		'plan/week-05.json',
		'schemas/plan-week.json',
		'data/normalized/sessions.json',
		'.github/workflows/ci.yml',
		'package.json',
		'pnpm-lock.yaml',
		'vite.config.ts',
		'features.yaml',
		'vercel.json',
		'a-new-folder/x.txt',
		'teams/x.md',
		'data/raw/README.md'
	])('%s needs the app jobs and the full checks (rules out listing what is code, which misses data, config or a new folder)', (file) => {
		expect(scopeOf([file])).toMatchObject({ app: true, tests: true });
	});

	it.each(['data/normalized/REPORT.md', 'prompts/head-coach.md', 'evals/coach/LEADERBOARD.md', '.claude/agents/oracle.md', '.claude/rules/design-system.md', 'src/README.md', 'docs/DESIGN.md'])('nested markdown %s is still built and tested (rules out a *.md that matches at any depth)', (file) => {
		expect(scopeOf([file])).toMatchObject({ app: true, tests: true });
	});

	it.each([
		['drizzle/0009_hold_seconds.sql', 'src/lib/server/db/migrate.spec.ts'],
		['prompts/head-coach.md', 'scripts/head-coach/record.spec.ts'],
		['static/manifest.webmanifest', 'src/pwa.spec.ts'],
		['verification/unattended.json', 'scripts/unattended.spec.ts']
	])('%s, which %s reads, needs the unit tests (rules out skipping a file the tests read as if it were docs)', (file, reader) => {
		expect(existsSync(path.join(repo, file))).toBe(true);
		expect(read(reader)).toContain(`${file.split('/')[0]}/`);
		expect(scopeOf([file])).toMatchObject({ app: true, tests: true });
	});

	it.each(['team/protocol.md', 'team/coaches.json', 'profiles/hinshaw.md'])('%s needs the full checks but no app job (rules out treating files the specs and the plan build read as prose)', (file) => {
		expect(scopeOf([file])).toEqual({ app: false, tests: true, e2e: false });
		expect(scopeOf([file, 'README.md'])).toEqual({ app: false, tests: true, e2e: false });
	});

	it.each(['README.md', 'AGENTS.md', 'CLAUDE.md', 'DESIGN.md', 'DESIGN-SYSTEM.md', 'data/README.md', '.sprint/tracker.md', '.sprint/ds/tracker.md', '.sprint/ds/exemption.json'])('%s alone needs neither (rules out paying for the suite on prose)', (file) => {
		expect(scopeOf([file])).toEqual({ app: false, tests: false, e2e: false });
	});

	it('one code file among many docs needs the full checks, wherever it is in the list (rules out reading only the first or last file, or needing every file to be code)', () => {
		const docs = Array.from({ length: 40 }, (_, i) => `profiles/notes-${i}.md`);
		for (const files of [['src/lib/domain/dose.ts', ...docs], [...docs, 'src/lib/domain/dose.ts', 'README.md']]) expect(scopeOf(files)).toEqual(all);
	});

	it('the label asks for the browser tests and changes nothing else (rules out a label that is ignored, or that turns every job on)', () => {
		expect(scopeOf(['README.md'], true)).toEqual({ app: false, tests: false, e2e: true });
	});
});

describe('the scope job decides from the pull request itself', () => {
	const none = { app: '', tests: '', e2e: '' };
	const run = { app: 'run', tests: 'run', e2e: 'run' };

	it.each<[string, GitHub, Record<string, string>]>([
		['prose', { files: ['README.md', '.sprint/tracker.md'] }, none],
		['team docs', { files: ['team/protocol.md'] }, { ...none, tests: 'run' }],
		['a script', { files: ['scripts/ledger.ts'] }, { ...run, e2e: '' }],
		['a page', { files: ['src/routes/+page.svelte'] }, run],
		['a page after 100 docs files (rules out reading only the first page of the listing)', { files: [...Array.from({ length: 100 }, (_, i) => `.sprint/${i}.md`), 'src/routes/+page.svelte'] }, run],
		['code renamed into docs (rules out counting only the new name)', { files: [{ filename: '.sprint/plan.md', previous_filename: 'src/lib/domain/plan.ts' }] }, run],
		['docs renamed into code (rules out counting only the old name)', { files: [{ filename: 'src/lib/domain/plan.ts', previous_filename: '.sprint/plan.md' }] }, run],
		['docs renamed within docs', { files: [{ filename: '.sprint/b.md', previous_filename: '.sprint/a.md' }] }, none],
		['an empty listing (rules out "nothing changed")', { files: [] }, run],
		['prose labelled screenshots', { files: ['README.md'], labels: ['ceo-review', 'screenshots'] }, { ...none, e2e: 'run' }],
		['prose labelled no-screenshots (rules out matching part of a label)', { files: ['README.md'], labels: ['no-screenshots'] }, none],
		// why: gh is still writing when grep has its match and leaves, so gh dies of a closed pipe
		['prose labelled screenshots, with more labels written after grep has left (rules out pipefail set before the label lookup)', { files: ['README.md'], labelsShell: 'echo screenshots; sleep 0.3; echo ceo-review; echo ci' }, { ...none, e2e: 'run' }]
	])('%s', async (_, github, outputs) => {
		const decision = await decide(pr, github);
		expect(decision, decision.stderr).toMatchObject({ result: 'success', outputs });
		expect(decision.calls).toContain('repos/jasontd92/golden-hour/pulls/118/files');
	});

	it.each([push, tick('schedule'), tick('workflow_dispatch')])('off a pull request ($event) everything runs, and GitHub is not asked (rules out a push or a tick that depends on a file list it does not have)', async (event) => {
		const decision = await decide(event, { filesShell: 'exit 1', labelsShell: 'exit 1' });
		expect(decision).toMatchObject({ result: 'success', outputs: run, calls: [] });
	});

	// why: on an HTTP error gh prints the error's body to stdout, where the file names go, and exits 1; a later page can fail after earlier ones were printed
	it.each([
		['refuses the request', `echo '{"message":"Server Error","status":"502"}'; exit 1`],
		['says nothing and fails', 'exit 1'],
		['fails after a first page of docs', 'echo README.md; exit 1']
	])('when the listing %s, the job fails with no answer, nothing else starts and ci-ok is red (rules out an API error that reads as "nothing changed")', async (_, filesShell) => {
		const decision = await decide(pr, { filesShell });
		expect(decision).toMatchObject({ result: 'failure', outputs: none });
		expect(Object.keys(started(pr, decision)).sort()).toEqual(['ci-ok', 'scope']);
		const results = Object.fromEntries(needsOf('ci-ok').map((name): [string, Result] => [name, name === 'scope' ? 'failure' : 'skipped']));
		expect(await verdicts(pr, [results], decision.outputs)).toEqual([false]);
	});

	it('it may not fail quietly (rules out continue-on-error)', () => {
		expect([jobs.scope!, ...jobs.scope!.steps!].filter((step) => step['continue-on-error'])).toEqual([]);
	});
});

describe('each change starts the jobs and checks it needs, and no others', () => {
	const pullRequestOnly = ['node scripts/provenance.ts "base..head"', 'node scripts/ledger.ts gate --changed "base...head"'];
	const checksOf = (steps: Record<string, Step[]>, run: Run) => steps.checks!.flatMap((step) => (step.run ? [fill(step.run, run)] : []));

	it('prose: provenance, the escape gate, policy and the specs that read the docs, and no other job (rules out dropping a cheap check with the heavy ones, or running the whole suite through an empty filter)', async () => {
		const steps = started(pr, await decide(pr, { files: ['README.md', 'data/README.md', '.sprint/tracker.md'] }));
		expect(judgingJobs(steps)).toEqual(['checks', 'ci-ok', 'scope']);
		expect(Object.keys(steps)).not.toContain('evidence');
		const ran = checksOf(steps, pr);
		expect(ran.slice(0, -1)).toEqual([...pullRequestOnly, 'pnpm policy']);
		expect(ran.at(-1)).toMatch(/^pnpm test:unit( \S+\.spec\.ts)+$/);
		expect(docSpecs()).toContain('scripts/design-system-rule.spec.ts');
		expect(docSpecs().filter((file) => !existsSync(path.join(repo, file)))).toEqual([]);
	});

	it.each<[string, string, string[]]>([
		['team/ or profiles/', 'team/protocol.md', []],
		['code that is not rendered', 'scripts/ledger.ts', ['bundle-budget', 'busy-calendar', 'sync-proof']],
		['a page', 'src/routes/+page.svelte', ['bundle-budget', 'busy-calendar', 'e2e', 'sync-proof']]
	])('%s: the checks in full, with exactly the other jobs it needs (rules out a condition on the wrong output)', async (_, file, others) => {
		const steps = started(pr, await decide(pr, { files: [file] }));
		expect(judgingJobs(steps)).toEqual(['checks', 'ci-ok', 'scope', ...others].sort());
		expect(checksOf(steps, pr)).toEqual([...pullRequestOnly, ...heavy]);
		expect('evidence' in steps).toBe(others.includes('e2e'));
	});

	it('the busy calendar writes a busy head-coach/, then runs the unit tests on it, on a pull request alone (rules out testing the live calendar, or a second suite on every push and tick)', () => {
		expect(started(pr, everything)['busy-calendar']!.map((step) => step.run ?? step.uses?.split('@')[0])).toEqual(['actions/checkout', './.github/actions/setup', 'node scripts/busy-head-coach.ts', 'pnpm test:unit']);
		for (const run of [push, tick('schedule'), tick('workflow_dispatch')]) expect(started(run, everything)).not.toHaveProperty('busy-calendar');
		expect([jobs['busy-calendar']!, ...jobs['busy-calendar']!.steps!].filter((step) => step['continue-on-error'])).toEqual([]);
	});

	it('a check that failed does not stop the ones after it, and a cancelled run stops them all (rules out losing the later failures, or success() left implied)', () => {
		const needs = { scope: everything };
		const steps = { setup: { outcome: 'success' as const, outputs: {} } };
		const after = (scope: Scope) => jobs.checks!.steps!.filter((step) => step.run && holds(step.if, pr, { needs, steps, ...scope })).length;
		expect(after({ ok: false })).toBe(pullRequestOnly.length + heavy.length);
		expect(after({ ok: false, cancelled: true })).toBe(0);
	});
});

describe('claim W4: the CI the coach\'s commit passes is the CI a merge to main gets', () => {
	const merged = commands(started(push, everything));

	// why: a called workflow keeps its caller's event, so nothing in ci.yml may depend on being a push
	it.each(['schedule', 'workflow_dispatch'])('called from a %s run, it runs every job and command a push to main runs, browser tests included (rules out a job skipped because the event is not a push, which counts as a pass)', async (event) => {
		expect(commands(started(tick(event), await decide(tick(event))))).toEqual(merged);
		expect(Object.keys(merged).sort()).toEqual(['bundle-budget', 'checks', 'ci-ok', 'e2e', 'scope', 'sync-proof']);
		expect(merged.checks).toEqual(heavy);
		expect(merged['bundle-budget']).toEqual(['pnpm build', 'node scripts/budgets.ts']);
		expect(merged.e2e).toEqual([expect.stringMatching(/^pnpm test:e2e /)]);
		expect(merged['sync-proof']).toEqual(['node scripts/sync-mutants.ts']);
	});

	it('each of those jobs checks out the commit it was given, and no job or step may fail quietly (rules out testing main instead of the candidate, or continue-on-error)', () => {
		const run = tick('schedule');
		for (const [name, steps] of Object.entries(started(run, everything))) {
			// why: ci-ok reads only the other jobs' results
			expect(steps.filter((s) => s.uses?.startsWith('actions/checkout@')).map((s) => fill(s.with?.ref, run)), name).toEqual(name === 'ci-ok' ? [] : [sha]);
			expect([jobs[name]!, ...steps].filter((s) => s['continue-on-error']), name).toEqual([]);
		}
	});

	it('on a pull request, and only there, the checks job runs the escape gate over its whole range, with the history to read it, and may not fail quietly (rules out a gate command that works but that CI never calls)', () => {
		const gates = (run: Run) => started(run, everything).checks!.filter((s) => s.run?.includes('ledger.ts gate'));
		expect(gates(pr).map((s) => fill(s.run, pr))).toEqual(['node scripts/ledger.ts gate --changed "base...head"']);
		expect(gates(pr)[0]).not.toHaveProperty('continue-on-error');
		expect(jobs.checks).not.toHaveProperty('continue-on-error');
		expect(fill(jobs.checks!.steps!.find((s) => s.uses?.startsWith('actions/checkout@'))!.with?.['fetch-depth'], pr)).toBe('0');
		expect(gates(push)).toEqual([]);
	});

	it('the calling job grants every permission a job in ci.yml asks for (rules out GitHub refusing to start the workflow at all, so the daily tick never runs)', () => {
		const granted = Object.values(workflowIn('coach-tick.yml').jobs).find((job) => job.uses === './.github/workflows/ci.yml')?.permissions ?? {};
		const rank = (level: string | undefined) => ['read', 'write'].indexOf(level ?? '');
		const asked = Object.values(jobs).flatMap((job) => Object.entries(job.permissions ?? ci.permissions ?? {}));
		expect(asked.filter(([scope, level]) => rank(granted[scope]) < rank(level))).toEqual([]);
	});
});

const ciOk = jobs['ci-ok']!;
const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;
// why: one bash forks a subshell per combination; starting a process for each of the thousands of them takes most of a minute
const verdictScript = (run: Run, combinations: Record<string, Result>[], outputs: Record<string, string>) =>
	combinations
		.map((results) => {
			const scope: Scope = { needs: Object.fromEntries(needsOf('ci-ok').map((name) => [name, { result: results[name]!, outputs: name === 'scope' ? outputs : {} }])) };
			const steps = ciOk.steps!.flatMap((step) => {
				if (!step.run) throw new Error(`this harness does not know ${step.uses}`);
				if (!holds(step.if, run, scope)) return [];
				const env = Object.entries({ ...fillAll(ciOk.env, run, scope), ...fillAll(step.env, run, scope) }).map(([k, v]) => `export ${k}=${quoted(v)}`);
				return [['( set -e', ...env, fill(step.run, run, scope), ') >/dev/null', '[ $? = 0 ] || ok=false'].join('\n')];
			});
			return ['ok=true', ...steps, 'echo $ok', ''].join('\n');
		})
		.join('');
async function verdicts(run: Run, combinations: Record<string, Result>[], outputs: Record<string, string>): Promise<boolean[]> {
	const { stdout, status } = await exec('bash', [], { input: verdictScript(run, combinations, outputs), env: { PATH: process.env.PATH } });
	const answers = stdout.trim().split('\n');
	if (status !== 0 || answers.length !== combinations.length || answers.some((a) => a !== 'true' && a !== 'false')) throw new Error(`ci-ok gave ${answers.length} answers to ${combinations.length} combinations`);
	return answers.map((answer) => answer === 'true');
}

describe('claim W6: ci-ok reports on every run, and passes only when every job the change needs passed and only the others were skipped', () => {
	// why: evidence only posts screenshots; any other job added to ci.yml counts as judging until it is named here
	const judging = Object.keys(jobs).filter((name) => name !== 'ci-ok' && name !== 'evidence');
	const combinations = judging.reduce<Record<string, Result>[]>((every, name) => every.flatMap((some) => (['success', 'failure', 'cancelled', 'skipped'] as const).map((result) => ({ ...some, [name]: result }))), [{}]);

	it('its check is named ci-ok, it starts even when a job failed or the run was cancelled, and it cannot fail quietly (rules out a required check that never reports, or a red one shown green)', () => {
		expect(ciOk.name ?? 'ci-ok').toBe('ci-ok');
		for (const cancelled of [false, true]) expect(holds(ciOk.if, pr, { ok: false, cancelled })).toBe(true);
		expect([ciOk, ...ciOk.steps!].filter((s) => s['continue-on-error'])).toEqual([]);
	});

	it('it waits for every job that judges the commit (rules out a job added later that main never requires)', () => {
		expect(needsOf('ci-ok').sort()).toEqual([...judging].sort());
		expect([...judging].sort()).toEqual(['bundle-budget', 'busy-calendar', 'checks', 'e2e', 'scope', 'sync-proof']);
	});

	it.concurrent.each<[string, Run, Record<string, string>, string[]]>([
		['a pull request of docs', pr, { app: '', e2e: '' }, []],
		['a pull request of docs labelled screenshots', pr, { app: '', e2e: 'run' }, ['e2e']],
		['a pull request that changes nothing rendered', pr, { app: 'run', e2e: '' }, ['busy-calendar', 'sync-proof', 'bundle-budget']],
		['a pull request that changes a page', pr, { app: 'run', e2e: 'run' }, ['busy-calendar', 'sync-proof', 'bundle-budget', 'e2e']],
		['a push to main', push, { app: 'run', e2e: 'run' }, ['sync-proof', 'bundle-budget', 'e2e']]
	])('%s: over every combination of results it passes only on the one its scope asks for (rules out reading only "failure", taking a skipped or cancelled job for a pass, a scope that failed and so skipped everything, or refusing a job skipped by design)', async (_, run, outputs, needed) => {
		const wants = (name: string): Result => (name === 'scope' || name === 'checks' || needed.includes(name) ? 'success' : 'skipped');
		// why: a job its own condition skips cannot succeed, so what ci-ok would say of that is nobody's claim
		const possible = combinations.filter((results) => judging.every((name) => wants(name) === 'success' || results[name] !== 'success'));
		const answers = await verdicts(run, possible, outputs);
		expect(possible.filter((results, i) => answers[i] !== judging.every((name) => results[name] === wants(name)))).toEqual([]);
		expect(answers.filter(Boolean)).toHaveLength(1);
	}, 60_000);

	it.each(['schedule', 'workflow_dispatch'])('a %s tick is judged exactly as a push to main (rules out excusing a job in the tick)', (event) => {
		const outputs = { app: 'run', e2e: 'run' };
		expect(verdictScript(tick(event), combinations, outputs)).toBe(verdictScript(push, combinations, outputs));
	});
});

describe('the browser tests in shards', () => {
	const { e2e, evidence } = jobs as { e2e: (typeof jobs)[string]; evidence: (typeof jobs)[string] };
	const shards = e2e.strategy?.matrix?.shard ?? [];
	const uploads = (shard: unknown) => e2e.steps!.filter((step) => step.uses?.startsWith('actions/upload-artifact@')).map((step) => ({ when: step.if, ...fillAll(step.with, pr, { matrix: { shard } }) }) as Record<string, string>);

	it('they wait only for the scope, and one failing shard leaves the others to finish (rules out browser tests that start after every check, or a fail-fast run that hides failures)', () => {
		expect(shards).toEqual([1, 2, 3, 4]);
		expect(needsOf('e2e')).toEqual(['scope']);
		expect(e2e.strategy!['fail-fast']).toBe(false);
	});

	it('every test runs in exactly one shard, and every shard has a screenshot to upload (rules out a matrix that does not cover the denominator, a test run twice, or a shard whose empty upload is an error)', async () => {
		const command = e2e.steps!.find((step) => step.run?.startsWith('pnpm test:e2e'))!.run!;
		const script = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts['test:e2e']!;
		expect(script).toBe('playwright test');
		interface Suite { title?: string; suites?: Suite[]; specs?: { title: string; file: string; line: number; column: number; tests: { projectName: string }[] }[] }
		const testsIn = async (args: string[]) => {
			// why: Playwright's default compile cache is shared, and a listing that reads a file another is still writing puts its tests at the wrong line
			const env = { ...process.env, PWTEST_CACHE_DIR: mkdtempSync(path.join(scratch, 'playwright-cache-')) };
			const { status, stdout, stderr } = await exec(path.join(repo, 'node_modules/.bin/playwright'), ['test', '--list', '--reporter=json', ...args], { cwd: repo, env });
			expect(status, stderr).toBe(0);
			// why: the listing gives one id to a test that runs in two projects, so a test is told apart by its place, its titles and its project
			const walk = (suite: Suite, above = ''): { key: string; file: string }[] => [
				...(suite.specs ?? []).flatMap((spec) => spec.tests.map((test) => ({ key: `[${test.projectName}] ${spec.file}:${spec.line}:${spec.column}${above} › ${spec.title}`, file: spec.file }))),
				...(suite.suites ?? []).flatMap((inner) => walk(inner, `${above} › ${inner.title ?? ''}`))
			];
			return walk(JSON.parse(stdout.slice(stdout.indexOf('{'))) as Suite);
		};
		const [whole, ...parts] = await Promise.all([[], ...shards.map((shard) => fill(command, pr, { matrix: { shard } }).split(/\s+/).slice(2))].map(testsIn));
		const keys = whole!.map(({ key }) => key);
		const sharded = parts.flat().map(({ key }) => key);
		expect(keys.length).toBeGreaterThan(100);
		expect(new Set(keys).size).toBe(keys.length);
		expect(sharded.filter((key, i) => sharded.indexOf(key) !== i), 'run twice').toEqual([]);
		expect(keys.filter((key) => !sharded.includes(key)), 'never run').toEqual([]);
		for (const part of parts) expect(part.some(({ file }) => read(`e2e/${file}`).includes('captureEvidence('))).toBe(true);
	}, 60_000);

	it('each shard uploads its screenshots, even when it failed, under a name of its own, and the evidence job merges them all and nothing else (rules out shards overwriting one artifact, or traces mixed in)', () => {
		const every = shards.map(uploads);
		expect(new Set(every.flat().map(({ name }) => name)).size).toBe(every.flat().length);
		const download = evidence.steps!.find((step) => step.uses?.startsWith('actions/download-artifact@'))!.with!;
		expect(download).toMatchObject({ 'merge-multiple': true, path: 'shots' });
		expect(download).not.toHaveProperty('name');
		for (const artifacts of every) {
			const merged = artifacts.filter(({ name }) => path.matchesGlob(name!, String(download.pattern)));
			expect(merged).toHaveLength(1);
			expect(merged[0]!.when).toBe('always()');
			expect(merged[0]!.path!.trim().split('\n')).toEqual(['test-results/screenshots/*.png', 'test-results/screenshots/*.json']);
		}
	});

	it('the evidence job posts for a pull request whose browser tests passed or failed, and not when they were skipped, cancelled or on main (rules out losing the screenshots of a failing run)', () => {
		const posts = (run: Run, result: Result) => holds(evidence.if, run, { needs: { e2e: { result, outputs: {} } }, ok: result === 'success' });
		expect((['success', 'failure', 'cancelled', 'skipped'] as const).map((result) => posts(pr, result))).toEqual([true, true, false, false]);
		expect(posts(push, 'success')).toBe(false);
	});
});

function docSpecs(): string[] {
	const step = jobs.checks!.steps!.find((s) => /^pnpm test:unit \S/.test(s.run ?? ''));
	return step?.run?.trim().split(/\s+/).slice(2) ?? [];
}

describe('a docs-only pull request runs every spec that reads the docs', () => {
	const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: repo, encoding: 'utf8' }).split('\0').filter((file) => file && existsSync(path.join(repo, file)));
	const docs = listed.filter((file) => !scopeOf([file]).tests);
	const fsReads = /^(readFile|readFileSync|open|openSync|createReadStream|lstatSync|statSync|realpathSync|existsSync|readdirSync)$/;

	const nameOf = (literal: string) => literal.replace(/^(\.{0,2}\/)+/, '');
	const namesDoc = (literal: string) => {
		const name = nameOf(literal);
		return docs.includes(name) || /^\.sprint(\/|$)/.test(name) || (/[*{?]/.test(name) && /md/.test(name) && docs.some((doc) => path.posix.matchesGlob(doc, name)));
	};
	// why: parsed, not grepped, so a comment that cites DESIGN.md is no reader, and a path kept in a constant or a template is
	function mentions(file: string, text: string): { named: boolean; read: boolean } {
		const found = { named: false, read: false };
		const visit = (node: ts.Node) => {
			if ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) && namesDoc(node.text)) found.named = true;
			// why: a spec that lists the whole repo can read the docs without naming one
			if (file.endsWith('.spec.ts') && ((ts.isStringLiteralLike(node) && node.text === 'ls-files') || (ts.isIdentifier(node) && node.text === 'listRepoFiles'))) found.named = true;
			if (ts.isCallExpression(node)) {
				const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : ts.isIdentifier(node.expression) ? node.expression.text : '';
				const [first] = node.arguments;
				if (fsReads.test(callee) && first && ts.isStringLiteralLike(first) && namesDoc(first.text)) found.read = true;
			}
			ts.forEachChild(node, visit);
		};
		visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
		return found;
	}

	// why: each names a doc without a unit test's result depending on the real one; look at how a file uses the name before adding it here
	const namesOnly: Record<string, string> = {
		'scripts/bench/leak-check.spec.ts': 'an entry in a made-up file list',
		'scripts/bench/mechanical.spec.ts': 'a file in a made-up repo',
		'scripts/check-md.spec.ts': 'an entry in a made-up file list',
		'scripts/check-md.ts': 'the allowlist; policy runs it on the real files, and policy runs for docs too',
		'scripts/check-tokens.spec.ts': 'lists the repo, then reads only components and stylesheets',
		'scripts/ci-docs-skip.spec.ts': 'the globs that define docs',
		'scripts/ci-scope.ts': 'the globs that define docs',
		'scripts/coach-tick-smoke.spec.ts': 'a file committed to a sandbox',
		'scripts/hooks/guard.spec.ts': 'an entry in a file list, and a file in a sandbox',
		'scripts/hooks/guard.ts': 'the name the merge guard compares with',
		'scripts/hooks/protected-merge.spec.ts': 'entries in file lists',
		'scripts/provenance.spec.ts': 'an entry in a file list, and a file in a sandbox',
		'scripts/sprint-exemption.ts': 'read from the repo it is given, which in every spec is a sandbox',
		'scripts/vercel-ignore.spec.ts': 'files committed to a sandbox'
	};

	it('the scan sees a reader however it spells the path, and not a comment or another folder\'s file (rules out a guard that passes because it finds nothing)', () => {
		const x = 'scripts/x.spec.ts';
		for (const text of ["readFileSync('AGENTS.md')", "const file = '../DESIGN.md';", 'read(`${root}/README.md`)', "path.join(root, '.sprint', 'tracker.md')", "globSync('*.md')", "globSync('**/*.md')", 'listRepoFiles().map(read)', "read('data/README.md')"]) expect(mentions(x, text).named, text).toBe(true);
		for (const text of ['// why: DESIGN.md §4', "read('docs/DESIGN.md')", "read('data/normalized/REPORT.md')", "'see DESIGN.md §1.8'", "globSync('src/**/*.ts')"]) expect(mentions(x, text).named, text).toBe(false);
		expect(docs).toEqual(expect.arrayContaining(['AGENTS.md', 'README.md', 'data/README.md', '.sprint/tracker.md']));
		expect(docSpecs().every((file) => mentions(file, read(file)).named)).toBe(true);
	});

	it('every file that names a real doc is in the docs-only step of ci.yml, or is known only to name it (rules out a new spec that reads a doc and is skipped when that doc changes)', () => {
		const code = listed.filter((file) => /^(src|lint|scripts|e2e)\/.*\.ts$/.test(file) && file !== 'scripts/ci-scope.spec.ts');
		const missing = code.filter((file) => !docSpecs().includes(file)).filter((file) => {
			const text = read(file);
			if (!/md|\.sprint|ls-files|listRepoFiles/.test(text)) return false;
			const { named, read: reads } = mentions(file, text);
			return reads || (named && !(file in namesOnly));
		});
		expect(missing).toEqual([]);
	});
});
