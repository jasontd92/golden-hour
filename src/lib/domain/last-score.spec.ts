import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Result, WorkoutsFile } from './history.ts';
import { ago, lastScores } from './last-score.ts';

const read = (file: string) => readFileSync(new URL(`../../../data/normalized/${file}`, import.meta.url), 'utf8');
const workouts = WorkoutsFile.parse(JSON.parse(read('workouts.json')));
const results = read('results.jsonl')
	.split('\n')
	.filter(Boolean)
	.map((line) => Result.parse(JSON.parse(line)));

describe('relative age reads like a feed', () => {
	it.each([
		['2026-12-01', 'today'],
		['2026-11-30', 'yesterday'],
		['2026-11-29', '2 days ago'],
		['2026-11-25', '6 days ago'],
		['2026-11-24', '1 week ago'],
		['2026-11-17', '2 weeks ago'],
		['2026-11-10', '3 weeks ago'],
		['2026-10-17', '1 month ago'],
		['2026-08-25', '3 months ago'],
		['2025-11-01', '1 year ago'],
		['2024-11-01', '2 years ago']
	])('%s seen on 2026-12-01 reads "%s" (rules out plural for 1, raw day counts, or missing units)', (date, text) => {
		expect(ago(date, '2026-12-01')).toBe(text);
	});

	it('a month-precision date counts from mid-month: 2026-11 is 2 weeks before Dec 1, and yesterday on Nov 16 (rules out counting from the 1st, which would say a month / 2 weeks)', () => {
		expect(ago('2026-11', '2026-12-01')).toBe('2 weeks ago');
		expect(ago('2026-11', '2026-11-16')).toBe('yesterday');
	});
});

describe('the last score is the latest dated, unconflicted result in results.jsonl', () => {
	it('Fran is 6:34 from 2025-08 (month precision), not the older 4:43 (rules out first row, best score, or day-precision only)', () => {
		expect(lastScores(['fran'], workouts, results, new Set())).toMatchObject({ fran: { name: 'Fran', score: '6:34', date: '2025-08' } });
	});

	it('Grace is 2:25 from 2024-02-10 and CrossFit Total is 750 from 2026-11-16 (rules out best-ever instead of latest)', () => {
		const last = lastScores(['grace', 'crossfit-total'], workouts, results, new Set());
		expect(last.grace).toMatchObject({ score: '2:25', date: '2024-02-10' });
		expect(last['crossfit-total']).toMatchObject({ score: '750', date: '2026-11-16' });
	});

	it('a conflicted result is skipped: CrossFit Total history up to 2023-08-07 gives 805, not the conflicted 845 of that day (rules out ignoring conflict)', () => {
		const upTo = results.filter((r) => r.workout !== 'crossfit-total' || (r.date !== undefined && r.date <= '2023-08-07'));
		expect(upTo.some((r) => r.workout === 'crossfit-total' && r.date === '2023-08-07' && r.conflict !== undefined)).toBe(true);
		expect(lastScores(['crossfit-total'], workouts, upTo, new Set())['crossfit-total']).toMatchObject({ score: '805' });
	});

	it('a test with no history has no last score (rules out an empty or "—" line)', () => {
		expect(lastScores(['max-ring-dips', 'max-hspu', 'mile-time-trial'], workouts, results, new Set())).toEqual({});
	});
});
