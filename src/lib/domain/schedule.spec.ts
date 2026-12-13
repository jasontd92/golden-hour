import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanWeek, type PlanSession } from './plan.ts';
import { clampWeek, focusDate, pickToday, planSessions, planWeekRange, requestedWeek, weekView, weekViewOf } from './schedule.ts';

const week1 = PlanWeek.parse(JSON.parse(readFileSync('plan/week-01.json', 'utf8')));
const plan = planSessions([week1]);
const titleOn = (date: string) => {
	const pick = pickToday(plan, date);
	return pick.kind === 'session' ? pick.session.title : 'Rest';
};

describe('pickToday', () => {
	it('shows the first session, flagged, before the plan starts', () => {
		for (const date of ['2026-11-17', '2026-11-30']) {
			const pick = pickToday(plan, date);
			expect(pick).toMatchObject({ kind: 'session', beforePlan: true, session: { date: '2026-12-01' } });
			expect(focusDate(pick)).toBe('2026-12-01');
		}
	});

	it("picks the day's session, and rest on a day without one", () => {
		expect(titleOn('2026-12-01')).toBe('Press + Pull-ups');
		expect(titleOn('2026-12-03')).toBe('Easy run + Skill practice');
		expect(titleOn('2026-12-06')).toBe('Rest');
		expect(titleOn('2027-06-01')).toBe('Rest');
		expect(focusDate(pickToday(plan, '2026-12-06'))).toBe('2026-12-06');
	});

	it('rests when there is no plan at all', () => {
		expect(pickToday([], '2026-12-07')).toEqual({ kind: 'rest', date: '2026-12-07' });
	});
});

describe('weekView', () => {
	it('lays out Monday to Sunday with a missing day as rest', () => {
		const view = weekView(plan, '2026-12-02');
		expect(view?.week).toBe(1);
		expect(view?.days.map((d) => d.date)).toEqual([
			'2026-11-30',
			'2026-12-01',
			'2026-12-02',
			'2026-12-03',
			'2026-12-04',
			'2026-12-05',
			'2026-12-06'
		]);
		expect(view?.days.map((d) => d.session === undefined)).toEqual([true, false, false, false, false, false, true]);
	});

	it('clamps to the first and last plan weeks', () => {
		expect(weekView(plan, '2026-11-17')?.days[0]?.date).toBe('2026-11-30');
		expect(weekView(plan, '2027-06-01')?.days[0]?.date).toBe('2026-11-30');
		expect(weekView([], '2026-12-07')).toBeUndefined();
	});
});

describe('week stepping', () => {
	const week2 = PlanWeek.parse(JSON.parse(readFileSync('plan/week-02.json', 'utf8')));
	const two = planSessions([week1, week2]);

	it('opens a week by its number, clamped to the plan (rules out stepping past week 1 or the last week)', () => {
		expect(planWeekRange(two)).toEqual({ first: 1, last: 2 });
		expect(weekViewOf(two, 2)?.week).toBe(2);
		expect(weekViewOf(two, 2)?.days[0]?.date).toBe('2026-12-07');
		expect(weekViewOf(two, 0)?.week).toBe(1);
		expect(weekViewOf(two, 9)?.week).toBe(2);
		expect(clampWeek(two, 5)).toBe(2);
		expect(weekViewOf([], 1)).toBeUndefined();
	});

	it('reads only a plain week number from the query (rules out NaN or a date opening a week)', () => {
		expect(requestedWeek('5')).toBe(5);
		expect(requestedWeek('13')).toBe(13);
		for (const bad of [null, '', 'x', '-1', '2.5', '2026-12-01', '123']) expect(requestedWeek(bad)).toBeUndefined();
	});
});

describe('planSessions', () => {
	const shift = (s: PlanSession, week: number, days: number): PlanSession => ({
		...s,
		week,
		date: new Date(Date.parse(`${s.date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
	});

	it('orders weeks by date whatever the file order', () => {
		const week2 = week1.map((s) => shift(s, 2, 7));
		expect(planSessions([week2, week1]).map((s) => s.week)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2]);
	});

	it('rejects two files that claim the same day', () => {
		expect(() => planSessions([week1, week1])).toThrow('plan has two sessions on 2026-12-01');
	});
});
