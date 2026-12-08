import { describe, expect, it, vi } from 'vitest';
import { lastBefore } from '#lib/domain/last-score.ts';
import { planLastScores } from './last-scores.ts';
import { loadPlan } from './plan.ts';

// why: the fixtures are the generated plan's tests (Fran Dec 7 and Feb 12, dips + L-sit Dec 10); serve generated weeks only, whichever the head coach replaced
vi.mock('./plan.ts', async (original) => {
	const real = await original<typeof import('./plan.ts')>();
	return { ...real, loadPlan: (files?: Record<string, unknown>) => real.loadPlan(files, {}) };
});

const none = () => undefined;

describe('an earlier plan session with the same single test and a logged score wins over history', () => {
	const scores = planLastScores();

	it('Fran on Feb 12 shows the 5:10 logged on Dec 7, dated Dec 7 (rules out history always winning)', () => {
		const logged = (date: string) => (date === '2026-12-07' ? '5:10' : undefined);
		expect(lastBefore('fran', scores, '2027-02-12', logged)).toMatchObject({ score: '5:10', date: '2026-12-07' });
	});

	it('with nothing logged, Fran on Feb 12 falls back to 6:34 from history (rules out no line without a log)', () => {
		expect(lastBefore('fran', scores, '2027-02-12', none)).toMatchObject({ score: '6:34', date: '2025-08' });
	});

	it("a score logged on the session's own day is not its last score (rules out showing today's result as last)", () => {
		const logged = (date: string) => (date === '2026-12-07' ? '5:10' : undefined);
		expect(lastBefore('fran', scores, '2026-12-07', logged)).toMatchObject({ score: '6:34', date: '2025-08' });
	});

	it('a session with several tests does not count: a Dec 10 ring-dip + L-sit score never stands in for the L-sit on Feb 23 (rules out any earlier session that lists the test)', () => {
		const logged = (date: string) => (date === '2026-12-10' ? '0:45' : undefined);
		expect(lastBefore('max-l-sit', scores, '2027-02-23', logged)).toMatchObject({ score: '25', date: '2025-08' });
	});

	it('Grace: the Jan 25 Grace-only session wins over the later 400 + Grace session (rules out taking the latest logged session regardless of its tests)', () => {
		const logged = (date: string) => ({ '2027-01-25': '2:40', '2027-02-27': '9:59' })[date];
		expect(lastBefore('grace', scores, '2027-03-01', logged)).toMatchObject({ score: '2:40', date: '2027-01-25' });
	});

	it("results on or after the session's date are not 'last': CrossFit Total on 2026-11-16 does not show that day's 750 (rules out no date bound)", () => {
		const last = lastBefore('crossfit-total', scores, '2026-11-16', none);
		expect(last === undefined || last.date < '2026-11-16', JSON.stringify(last)).toBe(true);
	});

	it('no plan session with tests gets a last score dated on or after it (rules out a future result as last)', () => {
		for (const session of loadPlan())
			for (const id of session.tests ?? []) {
				const last = lastBefore(id, scores, session.date, none);
				if (last) expect(last.date < session.date, `${session.date} ${id}`).toBe(true);
			}
	});
});
