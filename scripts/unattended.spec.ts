import { spawnSync } from 'node:child_process';
import { cpSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { escapeProblems, reachOf, readUnattended, unattendedProblems, type UnattendedPath } from './unattended.ts';

// why: the real list, workflows and proofs, each broken in one way at a time
const file = '.github/workflows/coach-tick.yml';
const paths = readUnattended();
const entry = paths['coach-tick']!;
const real = readFileSync(file, 'utf8');
const workflows = Object.fromEntries(globSync('.github/workflows/*.yml').map((name) => [name, readFileSync(name, 'utf8')]));
const proofs = entry.proofs!;
const proofFiles: Record<string, string | undefined> = Object.fromEntries(Object.values(proofs).map((proof) => [proof.file, readFileSync(proof.file, 'utf8')]));

const judge = (over: { workflow?: string; entry?: Partial<UnattendedPath>; files?: Record<string, string | undefined>; others?: Record<string, string> } = {}) =>
	unattendedProblems({ 'coach-tick': { ...entry, ...over.entry } }, { ...workflows, [file]: over.workflow ?? real, ...over.others }, (name) => ({ ...proofFiles, ...over.files })[name], () => true);
const swap = (text: string, from: string, to: string) => {
	if (!text.includes(from)) throw new Error(`the text to break is gone: ${from}`);
	return text.replace(from, () => to);
};

it('the repo as it stands has no problems (base: rules out the cases below failing for another reason)', () => {
	expect(judge()).toEqual([]);
});

describe('a workflow no person starts, that can write or use secrets, must be listed', () => {
	const other = '.github/workflows/nightly.yml';
	const nightly = (head: string, job = '    runs-on: ubuntu-latest\n    steps:\n      - run: "true"\n') => `${head}jobs:\n  work:\n${job}`;
	const daily = "on:\n  schedule:\n    - cron: '0 3 * * *'\n";
	const none = 'permissions: {}\n';
	const unlisted = (text: string) => judge({ others: { [other]: text } }).filter((p) => p.startsWith(other));

	it.each([
		['a top-level write', nightly(`${daily}permissions:\n  contents: write\n`)],
		['write-all', nightly(`${daily}permissions: write-all\n`)],
		['a write on one job only', nightly(`${daily}permissions:\n  contents: read\n`, '    permissions:\n      issues: write\n    steps: []\n')],
		['no permissions block, so the default token', nightly(daily)],
		['one job that states none beside one that does', `${nightly(daily, '    permissions: {}\n    steps: []\n')}  other:\n    steps: []\n`],
		['a named secret', nightly(`${daily}${none}`, '    env:\n      KEY: ${{ secrets.KEY }}\n    steps: []\n')],
		['toJSON(secrets)', nightly(`${daily}${none}`, '    env:\n      ALL: ${{ toJSON(secrets) }}\n    steps: []\n')],
		['a secret picked at run time', nightly(`${daily}${none}`, '    env:\n      KEY: ${{ secrets[matrix.key] }}\n    steps: []\n')],
		['secrets: inherit', nightly(`${daily}${none}`, '    uses: ./.github/workflows/ci.yml\n    secrets: inherit\n')]
	])('on a schedule with %s (rules out reading only a top-level permissions block or only secrets.NAME)', (_, text) => {
		expect(unlisted(text)).toHaveLength(1);
	});

	it.each(['on: status\n', 'on: [push, workflow_run]\n', 'on:\n  issue_comment:\n    types: [created]\n', 'on:\n  repository_dispatch:\n', 'on:\n  pull_request_target:\n'])('started by %j with a write (rules out watching for schedule alone, or one spelling of on)', (on) => {
		expect(unlisted(nightly(`${on}permissions:\n  contents: write\n`))).toHaveLength(1);
	});

	it.each([
		['a person starts it', nightly('on:\n  workflow_dispatch:\n  push:\n    branches: [main]\npermissions:\n  contents: write\n')],
		['it can only read', nightly(`${daily}permissions:\n  contents: read\n`)],
		['its only secret is the read-only token', nightly(`${daily}permissions:\n  contents: read\n`, '    env:\n      T: ${{ secrets.GITHUB_TOKEN }}\n    steps: []\n')]
	])('but not when %s (rules out demanding a listing for every workflow)', (_, text) => {
		expect(unlisted(text)).toEqual([]);
	});
});

describe('a listed workflow whose reach changed must be judged again', () => {
	it.each([
		['triggers', 'a second cron time', swap(real, "    - cron: '17 0-11,22,23 * * *'\n", "    - cron: '17 0-11,22,23 * * *'\n    - cron: '0 1 * * *'\n")],
		['triggers', 'a different cron time', swap(real, '17 0-11,22,23 * * *', '*/5 * * * *')],
		['triggers', 'a new event', swap(real, '  workflow_dispatch:\n', '  issue_comment:\n  workflow_dispatch:\n')],
		['writes', 'a new write on one job', swap(real, '    permissions:\n      contents: write\n', '    permissions:\n      contents: write\n      packages: write\n')],
		['writes', 'its permissions block removed', swap(real, 'permissions:\n  contents: read\n\n', '')],
		['secrets', 'a new secret', swap(real, '${{ secrets.SYNC_TOKEN }}', '${{ secrets.DATABASE_TOKEN }}')],
		['secrets', 'every secret at once', swap(real, '      SYNC_TOKEN:', '      ALL: ${{ toJSON(secrets) }}\n      SYNC_TOKEN:')],
		['secrets', 'secrets inherited by the workflow it calls', swap(real, '    uses: ./.github/workflows/ci.yml\n', '    uses: ./.github/workflows/ci.yml\n    secrets: inherit\n')]
	])('%s: %s (rules out comparing names without cron times, or only the workflow level)', (key, _, text) => {
		expect(judge({ workflow: text })).toEqual([expect.stringContaining(`coach-tick: ${key} are now`)]);
	});

	it('its reach is read whole: both triggers, all three writes, both secrets (rules out an entry that matches because both sides miss the same thing)', () => {
		expect(reachOf(real)).toEqual({ triggers: ['schedule 17 0-11,22,23 * * *', 'workflow_dispatch'], writes: ['contents', 'pull-requests', 'statuses'], secrets: ['AI_GATEWAY_API_KEY', 'SYNC_TOKEN'] });
	});
});

describe('what writes unattended has two running proofs', () => {
	it('with no proofs it fails, and the schema refuses one proof without the other (rules out closure standing in for satisfiable)', () => {
		expect(judge({ entry: { proofs: undefined } })).toEqual([expect.stringContaining('needs proofs')]);
		const dir = scratch();
		for (const missing of ['closure', 'satisfiable']) {
			writeFileSync(path.join(dir, 'verification/unattended.json'), JSON.stringify({ 'coach-tick': { ...entry, proofs: { ...entry.proofs, [missing]: undefined } } }));
			expect(() => readUnattended(dir), missing).toThrow(missing);
		}
	});

	describe.each([
		['closure', "describe('closure"],
		['satisfiable', "describe('satisfiability"]
	] as const)('%s', (property, group) => {
		const { file: proofFile, test } = proofs[property];
		const text = proofFiles[proofFile]!;
		const running = `it('${test}`;

		it.each([
			['skipped with it.skip', swap(text, running, `it.skip('${test}`)],
			['left as it.todo', swap(text, running, `it.todo('${test}`)],
			['commented out', swap(text, running, `// it('${test}`)],
			['inside describe.skip', swap(text, group, group.replace('describe(', 'describe.skip('))],
			['shut out by another test\'s it.only', `${text}\nit.only('x', () => {});\n`],
			['renamed', swap(text, test, 'some other claim')],
			['in a file that is gone', undefined]
		])('a proof %s does not count, and the other proof still does (rules out searching the file for the name alone, or one verdict for both)', (_, broken) => {
			expect(judge({ files: { [proofFile]: broken } })).toEqual([expect.stringContaining(`${property} proof "${test}" is not a running test in ${proofFile}`)]);
		});

		it.each(['src/lib/server/plan.ts', 'src/lib/server/mine.local.spec.ts'])('a proof in %s does not count, whatever it says (rules out a proof CI never runs)', (elsewhere) => {
			expect(judge({ entry: { proofs: { ...proofs, [property]: { file: elsewhere, test } } }, files: { [elsewhere]: text } })).toEqual([expect.stringContaining(`${property} proof ${elsewhere} is not a committed test file`)]);
		});
	});

	const { closure, satisfiable } = proofs;
	const absent = (property: string, test: string, from: string) => expect.stringContaining(`${property} proof "${test}" is not a running test in ${from}`) as string;
	it.each([
		['both name the closure file', closure.file, closure.file, [absent('satisfiable', satisfiable.test, closure.file)]],
		['both name the satisfiable file', satisfiable.file, satisfiable.file, [absent('closure', closure.test, satisfiable.file)]],
		['each names the other\'s file', satisfiable.file, closure.file, [absent('closure', closure.test, satisfiable.file), absent('satisfiable', satisfiable.test, closure.file)]]
	])('a file that holds only one proof does not vouch for the other: %s (rules out looking for a proof in any listed file, or stopping at the first one found)', (_, closureFile, satisfiableFile, problems) => {
		expect(judge({ entry: { proofs: { closure: { ...closure, file: closureFile }, satisfiable: { ...satisfiable, file: satisfiableFile } } } })).toEqual(problems);
	});
});

describe('what writes unattended has a gate that can stop it', () => {
	const gate = 'node scripts/ledger.ts gate coach-tick';
	type Step = { run?: string; if?: unknown; 'continue-on-error'?: unknown };
	const broken = (change: (step: Step, job: { 'continue-on-error'?: unknown }) => void) => {
		const tree = parse(real) as { jobs: Record<string, { steps?: Step[]; 'continue-on-error'?: unknown }> };
		const found = Object.values(tree.jobs).flatMap((job) => (job.steps ?? []).filter((s) => s.run === gate).map((step) => ({ job, step })));
		expect(found).toHaveLength(1);
		change(found[0]!.step, found[0]!.job);
		return stringify(tree);
	};

	it.each([
		['gone', broken((s) => { s.run = 'true'; })],
		['commented out', broken((s) => { s.run = `# ${gate}`; })],
		['a YAML comment', swap(real, `        run: ${gate}\n`, `        # run: ${gate}\n        run: "true"\n`)],
		['followed by || true', broken((s) => { s.run = `${gate} || true`; })],
		['only echoed', broken((s) => { s.run = `echo "${gate}"`; })],
		['for another path', broken((s) => { s.run = 'node scripts/ledger.ts gate photo-sync'; })],
		['switched off', broken((s) => { s.if = false; })],
		['switched off by an expression', broken((s) => { s.if = '${{ false }}'; })],
		['allowed to fail', broken((s) => { s['continue-on-error'] = true; })],
		['in a job allowed to fail', broken((_, job) => { job['continue-on-error'] = true; })]
	])('a gate that is %s is no gate (rules out searching the workflow for the command)', (_, workflow) => {
		expect(judge({ workflow })).toEqual([expect.stringContaining('has no step that runs')]);
	});
});

describe('escapes are written so the gate can read them', () => {
	const recorded = { at: '2026-12-18T06:24:50.813Z', what: 'w', found_by: 'f', should_have_caught: 'evals' };
	it.each([
		['with no path, as before paths existed', {}, 0],
		['fixed', { on: 'coach-tick', closed: { at: '2026-12-20T01:42:54Z', fixed_by: '#109' } }, 0],
		['accepted, on none', { on: 'none', closed: { at: '2026-12-20T01:42:54Z', accepted: 'why' } }, 0],
		['on a misspelled path', { on: 'coach-tik' }, 1],
		['closed with no reason', { on: 'coach-tick', closed: { at: '2026-12-20T01:42:54Z' } }, 1],
		['closed with an empty fix', { on: 'coach-tick', closed: { at: '2026-12-20T01:42:54Z', fixed_by: '' } }, 1]
	])('an escape %s gives %i-or-more problems as stated (rules out refusing old escapes, or passing half-written ones)', (_, over, problems) => {
		expect(escapeProblems({ 'e.json': { ...recorded, ...over } }, ['coach-tick'])).toHaveLength(problems);
	});
});

const dirs: string[] = [];
afterAll(() => {
	for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});
function scratch() {
	const dir = mkdtempSync(path.join(tmpdir(), 'unattended-'));
	dirs.push(dir);
	mkdirSync(path.join(dir, 'verification'), { recursive: true });
	return dir;
}

it('the command pnpm policy runs exits 0 on this repo\'s files and 1 once a workflow reaches further (rules out a check that prints and passes, or one nobody runs)', () => {
	const dir = scratch();
	for (const item of ['.github', 'verification', 'prompts', 'schemas', 'scripts', 'src/lib']) cpSync(item, path.join(dir, item), { recursive: true });
	const run = () => spawnSync('node', [path.resolve('scripts/unattended.ts')], { cwd: dir, encoding: 'utf8' });
	const clean = run();
	expect(clean.status, clean.stderr).toBe(0);
	writeFileSync(path.join(dir, file), swap(real, '17 0-11,22,23 * * *', '0 * * * *'));
	const changed = run();
	expect(changed.status).toBe(1);
	expect(changed.stderr).toContain('judge its risk again');
	const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
	expect(scripts.policy?.split(' && ')).toContain('node scripts/unattended.ts');
	expect(scripts.check?.split(' && ')).toContain('pnpm policy');
});
