import { describe, expect, it } from 'vitest';
import { dayFocus, evolutionWeeks, phaseName, PlanInputs, sessionDate, sessionId, weekdays } from './evolution.ts';
import { planWeeks, SessionId } from './plan.ts';

const weeks = Array.from({ length: evolutionWeeks }, (_, i) => i + 1);

describe('calendar', () => {
	it('is 13 weeks, the same in the generator and the schema', () => {
		expect([evolutionWeeks, planWeeks]).toEqual([13, 13]);
	});

	it('counts from Mon 2026-11-30, so the first session is Tue 12-01 and the last Sat is 2027-02-27', () => {
		expect(sessionDate('2026-11-30', 1, 'tue')).toBe('2026-12-01');
		expect(sessionDate('2026-11-30', 5, 'fri')).toBe('2027-01-01');
		expect(sessionDate('2026-11-30', 13, 'sat')).toBe('2027-02-27');
	});

	it('gives Mon to Sat the columns Squat, Press, Hard run, Easy run, Deadlift, Long run', () => {
		expect(weekdays.map((day, i) => `${day} ${dayFocus[i]}`)).toEqual(['mon Squat', 'tue Press', 'wed Hard run', 'thu Easy run', 'fri Deadlift', 'sat Long run']);
	});
});

describe('phases', () => {
	it('are Leader 1-6, Max test 7, Anchor 8-10, Deload 11, Retest 12-13 (rules out the week 11 TM test and a deload in 7)', () => {
		expect(weeks.map(phaseName)).toEqual([...Array(6).fill('Leader'), 'Max test', 'Anchor', 'Anchor', 'Anchor', 'Deload', 'Retest', 'Retest']);
	});
});

describe('session ids', () => {
	it('read like evo5-w05-wed, zero-padded, unique per day, and parse', () => {
		expect(sessionId(5, 'wed')).toBe('evo5-w05-wed');
		expect(sessionId(13, 'sat')).toBe('evo5-w13-sat');
		const ids = weeks.flatMap((week) => weekdays.map((day) => sessionId(week, day)));
		expect(new Set(ids).size).toBe(78);
		for (const id of ids) expect(SessionId.safeParse(id).success, id).toBe(true);
	});

	it.each(['2026-12-01', 'evo5-w5-wed', 'evo5-w05-sun', 'evo5-w05-wed-2', ''])('refuse %s (rules out reusing the date as the id)', (id) => {
		expect(SessionId.safeParse(id).success).toBe(false);
	});
});

describe('PlanInputs', () => {
	const perLift = <T>(value: T) => ({ squat: value, press: value, dl: value });
	const inputs = {
		firstMonday: '2026-11-30', maxes: { squat: 255, press: 160, dl: 335 }, run10kSeconds: 3183, run400Seconds: 70, run400Week8Seconds: null, mileSeconds: null,
		pullUps: 13, graceSeconds: 377, bike2MileSeconds: 316, fightGoneBad: 236, cleanAndJerk: null, handstandPushUps: null, ringDips: null,
		lSitSeconds: null, missedRepInCycle1: perLift(false), missedRepInCycle2: perLift(false), testReps: perLift(null),
		bestPrSet: perLift(null), returnTrainingMax: perLift(null)
	};

	it('take skipped as a week 7 result and no other word (rules out any string, which a typo would pass)', () => {
		const result = (squat: unknown) => PlanInputs.safeParse({ ...inputs, testReps: { ...perLift(null), squat } }).success;
		expect(['skipped', 'skip', ''].map(result)).toEqual([true, false, false]);
	});

	it('take a returning training max for cycle 1, 2 or 3 only (rules out a cycle that silently replaces nothing)', () => {
		const cut = (cycle: number) => PlanInputs.safeParse({ ...inputs, returnTrainingMax: { ...perLift(null), dl: { cycle, pounds: 250 } } }).success;
		expect([0, 1, 2, 3, 4].map(cut)).toEqual([false, true, true, true, false]);
	});

	it('let a test be blank or zero, which differ, and reject a missing lift or an unknown key', () => {
		expect(PlanInputs.safeParse(inputs).success).toBe(true);
		expect(PlanInputs.parse({ ...inputs, testReps: { ...perLift(null), squat: 0 } }).testReps).toEqual({ squat: 0, press: null, dl: null });
		expect(PlanInputs.safeParse({ ...inputs, maxes: { squat: 255, press: 160 } }).success).toBe(false);
		expect(PlanInputs.safeParse({ ...inputs, trainingMaxes: {} }).success).toBe(false);
	});
});
