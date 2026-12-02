import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// why: the brief's empirical check, run for real: a copy of the repo, a source sentence changed under two app-text fixes in two weeks, and the real command
const repo = process.cwd();
const skipped = new Set(['node_modules', '.git', '.svelte-kit', 'test-results', 'playwright-report', '.vercel', 'build', 'coverage', 'reports']);
const planFiles = (dir: string) => readdirSync(path.join(dir, 'plan')).filter((n) => n.startsWith('week-')).toSorted();

function copyOfRepo(): string {
	const dir = mkdtempSync(path.join(tmpdir(), 'plan-generate-'));
	cpSync(repo, dir, { recursive: true, filter: (src) => !skipped.has(path.relative(repo, src).split(path.sep)[0] ?? '') });
	symlinkSync(path.join(repo, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
	return dir;
}

const generate = (dir: string) => spawnSync(process.execPath, ['scripts/plan-generate.ts'], { cwd: dir, encoding: 'utf8', timeout: 60_000 });

interface FixTarget {
	session: string;
	block: string;
	week: string;
	sentence: string;
	changed: string;
}

// why: each sentence appears once in its week's source and inside the "from" text of that block's app-text fix
const targets: FixTarget[] = [
	{ session: 'evo5-w01-tue', block: 'Pull-ups', week: 'week-01', sentence: 'RPE 6 or less; stop when a rep slows.', changed: 'RPE 6 or less; stop once a rep slows.' },
	{ session: 'evo5-w08-fri', block: 'Row 5k', week: 'week-08', sentence: '5,000 m row for time; even splits.', changed: '5,000 m row for time, with even splits.' }
];

type AppText = Record<string, { blocks?: Record<string, { fix?: [string, string][] }> }>;
const appText = JSON.parse(readFileSync(path.join(repo, 'team/evo5/app-text.json'), 'utf8')) as AppText;
const fixFrom = (t: FixTarget) => appText[t.session]!.blocks![t.block]!.fix!.map(([from]) => from).find((from) => from.includes(t.sentence))!;

describe('PR #56 claim 3: plan:generate names every app-text edit that no longer matches, one line each, and exits 1', () => {
	let valid: string;
	let broken: string;

	beforeAll(() => {
		valid = copyOfRepo();
		broken = copyOfRepo();
		for (const t of targets) {
			const file = path.join(broken, 'team/evo5/weeks', `${t.week}.md`);
			const source = readFileSync(file, 'utf8');
			expect(source.split(t.sentence), `${t.week} has "${t.sentence}" once`).toHaveLength(2);
			writeFileSync(file, source.replace(t.sentence, t.changed));
		}
	}, 60_000);

	afterAll(() => {
		for (const dir of [valid, broken]) if (dir) rmSync(dir, { recursive: true, force: true });
	});

	it('the targets are real: each changed sentence sits in that block\'s app-text fix (positive control)', () => {
		for (const t of targets) expect(fixFrom(t), `${t.session} ${t.block}`).toContain(t.sentence);
	});

	it('a valid copy generates byte-identically to the committed plan and exits 0 (rules out the error path firing on a clean plan, or the output changing)', () => {
		const run = generate(valid);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		expect(planFiles(valid)).toEqual(planFiles(repo));
		for (const name of planFiles(repo)) expect(readFileSync(path.join(valid, 'plan', name), 'utf8'), name).toBe(readFileSync(path.join(repo, 'plan', name), 'utf8'));
	}, 60_000);

	describe('a source sentence changed under two fixes, in week 1 and week 8', () => {
		let run: ReturnType<typeof generate>;
		let lines: string[];
		beforeAll(() => {
			run = generate(broken);
			lines = run.stderr.split('\n').filter((l) => l.length > 0);
		}, 60_000);

		it('exits with status 1 (rules out exit 0, writing a plan anyway; an uncaught throw also exits 1, so the next test is what rules that out)', () => {
			expect(run.status).toBe(1);
		});

		it('every stderr line starts "plan:generate: " and none is a stack trace (rules out printing the raw Error with "    at ..." frames)', () => {
			expect(lines.length).toBeGreaterThan(0);
			for (const line of lines) expect(line).toMatch(/^plan:generate: /);
			expect(run.stderr).not.toMatch(/^\s+at /m);
			expect(run.stderr).not.toMatch(/Error:/);
		});

		it('one line per problem: each fix is named once, with its session id, block name and unmatched text JSON-quoted on that line (rules out stopping at the first problem, i.e. week 1 only)', () => {
			for (const t of targets) {
				const quoted = JSON.stringify(fixFrom(t));
				const naming = lines.filter((l) => l.includes(t.session) && l.includes(t.block) && l.includes(quoted));
				expect(naming, `${t.session} ${t.block} in:\n${run.stderr}`).toHaveLength(1);
			}
			expect(lines).toHaveLength(targets.length);
		});

		it('the committed plan files in the copy are left as they were (rules out deleting the old weeks before failing)', () => {
			for (const name of planFiles(repo)) expect(readFileSync(path.join(broken, 'plan', name), 'utf8'), name).toBe(readFileSync(path.join(repo, 'plan', name), 'utf8'));
		});
	});
});
