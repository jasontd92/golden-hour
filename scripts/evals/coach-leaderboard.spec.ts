import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { markdownProblems } from '../check-md.ts';
import { defaultModels } from '../coach-tick.ts';
import { frozenHeadCoach, frozenRepo } from '../fixtures/frozen-repo.ts';
import { leaderboard } from './coach-leaderboard.ts';
import { readResults, type EvalResult } from './coach-eval.ts';
import { select, summarize, table } from './coach-report.ts';

type Labelled = EvalResult & { label?: string };

// why: real data. Three saved runs from evals/coach/results.jsonl (append-only): a provider failure (line 1), a gpt-6.1-terra rewrite-week (line 315, round2b) and a gpt-6.1-terra rewrite-days (line 338, round2d). They are relabelled and re-timed into three rounds, so the order the leaderboard must produce differs from alphabetical, descending alphabetical, file order and last-run order
const saved = readResults();
// why: re-grading reads the coach's weeks from the working directory, so both this process and the CLI below are given the same frozen ones
const repo = process.cwd();
const frozen = frozenRepo();
process.chdir(frozen);
afterAll(() => {
	process.chdir(repo);
	rmSync(frozen, { recursive: true, force: true });
});
const infraRun = saved[0]!;
const weekRun = saved[314]!;
const daysRun = saved[337]!;
const run = (base: EvalResult, label: string, at: string, model: string, costUsd: number): Labelled => ({ ...base, label, at, model, costUsd });

// why: mike is newest by first run (Denver 2026-12-16 13:00 and 20:00, the second 2026-12-17 in UTC); zulu is middle and holds the provider failure; alpha is oldest by first run but newest by last (Denver 2026-12-15 to 2026-12-17), the only round with rewrite-week, and has the cheapest rewrite-days model
const results: Labelled[] = [
	run(daysRun, 'zulu', '2026-12-16T05:00:00.000Z', 'lab/zulu-days', 0.3),
	run(infraRun, 'zulu', '2026-12-16T06:00:00.000Z', 'lab/zulu-days', 0.02),
	run(daysRun, 'alpha', '2026-12-15T18:00:00.000Z', 'lab/cheap-days', 0.01),
	run(weekRun, 'alpha', '2026-12-15T19:00:00.000Z', 'lab/old-week', 0.07),
	run(daysRun, 'mike', '2026-12-16T20:00:00.000Z', 'lab/mike-days', 0.5),
	run(daysRun, 'mike', '2026-12-17T03:00:00.000Z', 'lab/mike-days', 0.5),
	run(daysRun, 'alpha', '2026-12-18T00:30:00.000Z', 'lab/cheap-days', 0.01)
];
const text = leaderboard(results);
const lines = text.split('\n');
const headings = lines.filter((l) => l.startsWith('## '));
const headerRow = (job: string) => lines.find((l) => l.startsWith(`| ${job} |`)) ?? '';
const sectionOf = (label: string) => {
	const start = lines.findIndex((l) => l.startsWith(`## ${label} `));
	const next = lines.findIndex((l, i) => i > start && l.startsWith('## '));
	return lines.slice(start, next < 0 ? undefined : next).join('\n');
};

describe('fixture preconditions (real runs)', () => {
	it('the real terra runs are each selectable for their job, and the first line is a provider failure', () => {
		expect(select(summarize([weekRun]), 'rewrite-week')).toBeDefined();
		expect(select(summarize([daysRun]), 'rewrite-days')).toBeDefined();
		expect(infraRun.attempts).toBe(0);
		expect(infraRun.valid).toBe(false);
	});
});

describe('the header table: production model per job, and the latest round’s pick', () => {
	it('each job’s row names its coach-tick defaultModels model (rules out a hard-coded or missing production column)', () => {
		for (const job of ['rewrite-week', 'rewrite-days'] as const) expect(headerRow(job), job).toContain(defaultModels[job]);
	});

	it('rewrite-days: the pick is the newest round’s model, named with that round, not the cheapest across all rounds (rules out selecting from every run pooled)', () => {
		expect(headerRow('rewrite-days')).toContain('lab/mike-days');
		expect(headerRow('rewrite-days')).toContain('mike');
		expect(headerRow('rewrite-days')).not.toContain('lab/cheap-days');
	});

	it('rewrite-week: newer rounds hold none, so the pick comes from the newest round that does (rules out only looking at the newest round)', () => {
		expect(headerRow('rewrite-week')).toContain('lab/old-week');
		expect(headerRow('rewrite-week')).toContain('alpha');
	});
});

describe('total spend and run count', () => {
	it('sums every run’s cost and counts every run, provider failures included (rules out counting only valid runs)', () => {
		const spent = results.reduce((t, r) => t + r.costUsd, 0);
		expect(text).toContain(`$${spent.toFixed(2)}`);
		expect(text).toMatch(new RegExp(`\\b${results.length} runs`));
	});
});

describe('one section per label, newest first by first run time', () => {
	it('three sections in the order mike, zulu, alpha (rules out alphabetical, reverse alphabetical, file order, or sorting by last run)', () => {
		expect(headings.map((h) => h.slice(3).split(' ')[0])).toEqual(['mike', 'zulu', 'alpha']);
	});

	it('each heading has its run count and its cost (rules out pooled counts or costs)', () => {
		expect(headings[0]).toContain('2 runs');
		expect(headings[0]).toContain('$1.00');
		expect(headings[1]).toContain('2 runs');
		expect(headings[1]).toContain('$0.32');
		expect(headings[2]).toContain('3 runs');
		expect(headings[2]).toContain('$0.09');
	});

	it('mike ran on one Denver day, though two UTC days: one date, 2026-12-16 (rules out UTC dates, and a range for a one-day round)', () => {
		expect(headings[0]).toContain('2026-12-16');
		expect(headings[0]).not.toContain('2026-12-17');
	});

	it('alpha spans Denver 2026-12-15 to 2026-12-17: both ends appear, not the UTC 2026-12-18 (rules out a single date for a multi-day round, or UTC)', () => {
		expect(headings[2]).toContain('2026-12-15');
		expect(headings[2]).toContain('2026-12-17');
		expect(headings[2]).not.toContain('2026-12-18');
	});

	it('each section holds coach-report’s table of that label’s runs only (rules out the table of every run, or another layout)', () => {
		for (const label of ['mike', 'zulu', 'alpha']) {
			expect(sectionOf(label), label).toContain(table(summarize(results.filter((r) => r.label === label))));
		}
		expect(sectionOf('mike')).not.toContain('lab/cheap-days');
	});
});

describe('the CLI writes the file, and --check exits 1 when it differs from what the saved runs generate', () => {
	const script = path.resolve('scripts/evals/coach-leaderboard.ts');
	let dir = '';
	const node = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
	const file = () => path.join(dir, 'evals/coach/LEADERBOARD.md');
	const jsonl = (rows: object[]) => rows.map((r) => `${JSON.stringify(r)}\n`).join('');

	beforeAll(() => {
		// why: the saved runs and the leaderboard are the temp directory's own; the rest is linked in
		dir = mkdtempSync(path.join(tmpdir(), 'leaderboard-'));
		for (const name of ['scripts', 'plan']) symlinkSync(path.join(repo, name), path.join(dir, name));
		symlinkSync(frozenHeadCoach, path.join(dir, 'head-coach'));
		mkdirSync(path.join(dir, 'evals/coach'), { recursive: true });
		writeFileSync(path.join(dir, 'evals/coach/results.jsonl'), jsonl(results.slice(0, 4)));
	});
	afterAll(() => rmSync(dir, { recursive: true, force: true }));

	it('without a file, --check exits 1 (rules out treating a missing leaderboard as current)', () => {
		expect(node('--check').status).toBe(1);
	});

	it('a plain run writes exactly leaderboard(saved runs) plus a newline, and --check then exits 0 (rules out a writer and checker that disagree)', () => {
		expect(node().status).toBe(0);
		expect(readFileSync(file(), 'utf8')).toBe(`${leaderboard(results.slice(0, 4))}\n`);
		expect(node('--check').status).toBe(0);
	});

	it('a hand edit makes --check exit 1 and leaves the file as edited (rules out a check that rewrites instead of failing)', () => {
		const edited = `${readFileSync(file(), 'utf8')}hand edit\n`;
		writeFileSync(file(), edited);
		expect(node('--check').status).toBe(1);
		expect(readFileSync(file(), 'utf8')).toBe(edited);
		expect(node().status).toBe(0);
	});

	it('a new saved run makes the old file stale: --check exits 1 until regenerated (rules out a check that only compares formatting)', () => {
		expect(node('--check').status).toBe(0);
		appendFileSync(path.join(dir, 'evals/coach/results.jsonl'), jsonl(results.slice(4, 5)));
		expect(node('--check').status).toBe(1);
		expect(node().status).toBe(0);
		expect(node('--check').status).toBe(0);
	});
});

describe('check-md allows exactly the generated leaderboard', () => {
	it('evals/coach/LEADERBOARD.md passes (rules out the generated file failing pnpm check)', () => {
		expect(markdownProblems(['evals/coach/LEADERBOARD.md'])).toEqual([]);
	});

	it('other markdown under evals/ still fails (rules out allowing evals/** or evals/coach/*.md)', () => {
		const stray = ['evals/coach/NOTES.md', 'evals/LEADERBOARD.md', 'evals/coach/round2/LEADERBOARD.md', 'evals/coach/leaderboard.md'];
		expect(markdownProblems(stray)).toHaveLength(stray.length);
	});
});
