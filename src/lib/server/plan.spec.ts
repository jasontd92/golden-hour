import { describe, expect, it } from 'vitest';
import { loadPlan } from './plan.ts';

describe('loadPlan', () => {
	it('reads all 13 plan weeks at build time, in date order', () => {
		const plan = loadPlan();
		expect(plan[0]).toMatchObject({ id: 'evo5-w01-tue', date: '2026-12-01', week: 1, title: 'Press + Pull-ups' });
		expect(plan.at(-1)).toMatchObject({ id: 'evo5-w13-sat', date: '2027-02-27', week: 13, title: '400 test + Grace' });
		expect(plan.map((s) => s.date)).toEqual(plan.map((s) => s.date).toSorted());
	});

	it('fails the build on a file that is not a PlanWeek', () => {
		expect(() => loadPlan({ '/plan/week-bad.json': [{ date: 'Monday' }] })).toThrow('/plan/week-bad.json');
	});
});
