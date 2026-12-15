import { describe, expect, it } from 'vitest';
import weekOne from '../../../../plan/week-01.json' with { type: 'json' };
import weekNine from '../../../../plan/week-09.json' with { type: 'json' };
import weekTwelve from '../../../../plan/week-12.json' with { type: 'json' };
import weekThirteen from '../../../../plan/week-13.json' with { type: 'json' };
import { PlanWeek } from '#lib/domain/plan.ts';
import { logSteps, nextLabel, repsTarget, stepTitle } from './steps.ts';

const sessions = PlanWeek.parse(weekNine);

describe('logSteps', () => {
	const steps = logSteps(sessions[0]!);
	const pressDay = logSteps(PlanWeek.parse(weekOne)[0]!);

	it('steps through percent sets in plan order and skips non-set work', () => {
		expect(steps.map((s) => [s.blockIndex, s.prescriptionIndex, s.setIndex])).toEqual([
			[1, 0, 0], [1, 0, 1], [1, 0, 2],
			[1, 3, 0], [1, 3, 1], [1, 3, 2]
		]);
		expect(logSteps(sessions.at(-1)!)).toEqual([]);
	});

	it('loads each percent set from the training max and keeps bodyweight sets unloaded', () => {
		expect(steps.slice(0, 3).map((s) => [s.load, s.reps, s.amrap])).toEqual([
			[165, 3, false],
			[190, 3, false],
			[210, 3, true]
		]);
		// why: since r1 the Dec 1 Accessory (block 3) has 6 guided sets after the press and pull-ups
		expect(pressDay.map((s) => s.blockIndex)).toEqual([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3]);
		expect(pressDay[6]).toMatchObject({ movement: 'pull_up', reps: 5, amrap: false });
		expect(pressDay[6]).not.toHaveProperty('load');
	});

	it('names the set in context and the target reps', () => {
		expect(stepTitle(steps[2]!)).toBe('Back squat · 3 of 3');
		expect(repsTarget(steps[2]!)).toBe('3 or more reps');
		expect(repsTarget(steps[0]!)).toBe('3 reps');
		// why: re-prescribed for movement variants: every pull-up in the plan is strict, and the title names it so
		expect(stepTitle(pressDay[6]!)).toBe('Strict pull-up · 1 of 5');
	});

	it('labels the next set: a new group by its summary, the same group by its set, each load with its unit (rules out "190 × 3" with no lb, or lb on a bodyweight set)', () => {
		expect(nextLabel(steps, 0)).toBe('190 lb × 3');
		expect(nextLabel(steps, 1)).toBe('210 lb × 3+');
		expect(nextLabel(steps, 2)).toBe('3 × 5 at 165 lb');
		expect(nextLabel(pressDay, 5)).toBe('Strict pull-ups 5 × 5');
		expect(nextLabel(pressDay, 6)).toBe('5 strict pull-ups');
		expect(nextLabel(steps, steps.length - 1)).toBeUndefined();
	});

	it('logs every CrossFit Total attempt, the third by feel with no load (rules out dropping the attempts that can set a max)', () => {
		const total = logSteps(PlanWeek.parse(weekTwelve)[0]!).filter((s) => s.movement === 'back_squat');
		expect(total.map((s) => [s.load, s.reps])).toEqual([[100, 5], [155, 3], [190, 1], [210, 1], [230, 1], [245, 1], [undefined, 1]]);
		expect(total.map((s) => [s.enterLoad, s.caption])).toEqual([...Array(6).fill([undefined, undefined]), [true, 'Attempt 3']]);
	});
});

describe('the Friday clean and jerk single', () => {
	const friday = PlanWeek.parse(weekOne).find((s) => s.id === 'evo5-w01-fri')!;
	const steps = logSteps(friday);

	// why: r1 added the 3 × 5 at 180 back-off sets after the three main deadlift sets
	it('is one step of one rep with no load, then the three main and three back-off deadlift sets (rules out logging the build-up, or a prescribed load)', () => {
		expect(steps.map((s) => [s.movement, s.load, s.reps, s.setCount, s.enterLoad, s.backOff === true])).toEqual([
			['clean_and_jerk', undefined, 1, 1, true, false],
			['deadlift', 180, 5, 3, undefined, false],
			['deadlift', 210, 5, 3, undefined, false],
			['deadlift', 240, 5, 3, undefined, false],
			['deadlift', 180, 5, 3, undefined, true],
			['deadlift', 180, 5, 3, undefined, true],
			['deadlift', 180, 5, 3, undefined, true]
		]);
	});

	it('is announced and titled as a single (rules out it taking the deadlift title or label)', () => {
		expect(stepTitle(steps[0]!)).toBe('Clean and jerk · 1 of 1');
		expect(nextLabel(steps, 0)).toBe('180 lb × 5');
	});
});

describe('a max set with no target', () => {
	const steps = logSteps(PlanWeek.parse(weekThirteen)[1]!);
	const dips = steps.findIndex((s) => s.movement === 'dip');

	it('logs the ring-dip max as one set with no target, counted up from zero', () => {
		expect(steps[dips]).toMatchObject({ blockIndex: 1, prescriptionIndex: 1, setIndex: 0, setCount: 1, amrap: true, groupSummary: 'Max dips' });
		expect(steps[dips]).not.toHaveProperty('reps');
		expect(repsTarget(steps[dips]!)).toBe('max reps');
		expect(stepTitle(steps[dips]!)).toBe('Dip · 1 of 1');
	});

	it('is announced by its summary as the next set', () => {
		expect(nextLabel(steps, dips - 1)).toBe('Max dips');
	});
});
