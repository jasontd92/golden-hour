import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coachWeeks, loadCoachUpdates } from './coach.ts';

// why: the same frozen history the e2e build serves (e2e/vite.config.ts): the real 2026-12-08 rewrite of week 2, the failure it answered, a weekly write it replaced after two tries, and an earlier failure answered the next night
const dir = 'e2e/fixtures/coach';
const logs = { '/head-coach/decisions.jsonl': readFileSync(`${dir}/decisions.jsonl`, 'utf8') };
const changes = Object.fromEntries(readdirSync(`${dir}/changes`).map((name) => [`/head-coach/changes/${name}`, JSON.parse(readFileSync(`${dir}/changes/${name}`, 'utf8')) as unknown]));
const weeks = { '/head-coach/weeks/week-02.json': JSON.parse(readFileSync(`${dir}/weeks/week-02.json`, 'utf8')) as unknown };

describe('loadCoachUpdates', () => {
	it('with no decisions file and no change files (main before the first tick) there are no updates, and nothing throws', () => {
		expect(loadCoachUpdates({}, {})).toEqual([]);
	});

	it('the frozen history gives two updates, newest first: every failure a later success answered or replaced is gone (rules out a stopped write of week 2 standing beside the rewrite of week 2)', () => {
		const out = loadCoachUpdates(logs, changes);
		expect(out.map((u) => [u.today, u.action, u.outcome, u.retry])).toEqual([
			['2026-12-08', 'rewrite-days', 'applied', undefined],
			['2026-12-03', 'rewrite-days', 'applied', undefined]
		]);
	});

	it('an applied line finds its change file by the change name on the line, so its days and numbers show (rules out keying change files by their full path)', () => {
		const [rewrite] = loadCoachUpdates(logs, changes);
		expect(rewrite!.days.map((d) => [d.date, d.kind])).toEqual([
			['2026-12-08', 'replaced'],
			['2026-12-09', 'replaced'],
			['2026-12-10', 'replaced'],
			['2026-12-11', 'replaced'],
			['2026-12-12', 'edited']
		]);
		expect(rewrite!.dose?.before.minutes).toBe(285);
		expect(rewrite!.dose?.after.minutes).toBe(328);
	});

	it('a change file that is not a valid week fails loudly rather than rendering a wrong diff', () => {
		expect(() => loadCoachUpdates(logs, { '/head-coach/changes/2026-12-08-w02-days.json': { before: [{ date: 'nope' }], after: [] } })).toThrow();
	});
});

describe('coachWeeks', () => {
	it('names the weeks the coach has written', () => {
		expect(coachWeeks(weeks)).toEqual([2]);
		expect(coachWeeks({})).toEqual([]);
	});
});
