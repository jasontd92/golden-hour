import { describe, expect, it } from 'vitest';
import weekOne from '../../../../plan/week-01.json' with { type: 'json' };
import weekNine from '../../../../plan/week-09.json' with { type: 'json' };
import { PlanWeek } from '#lib/domain/plan.ts';
import { logSteps, stepTitle } from './steps.ts';

const pressDay = logSteps(PlanWeek.parse(weekOne).find((s) => s.date === '2026-12-01')!);
const squatDay = logSteps(PlanWeek.parse(weekNine).find((s) => s.date === '2027-01-25')!);

describe('back-off steps on the set screen', () => {
	// why: the r1 Accessory's second set line is not back-off, and since #55 its signed "Alternate press and row" walks press, row, press, row
	it('Dec 1: only the 3 × 5 at 90 sets are back-off; main sets, pull-ups and the alternating accessory floor press and row are not (rules out every set of the block, any second set line, or none)', () => {
		expect(pressDay.map((s) => [s.movement, s.prescriptionIndex, s.backOff === true])).toEqual([
			['shoulder_press', 0, false], ['shoulder_press', 0, false], ['shoulder_press', 0, false],
			['shoulder_press', 1, true], ['shoulder_press', 1, true], ['shoulder_press', 1, true],
			...Array(5).fill(['pull_up', 0, false]),
			['bench_press', 0, false], ['weighted_row', 1, false],
			['bench_press', 0, false], ['weighted_row', 1, false],
			['bench_press', 0, false], ['weighted_row', 1, false]
		]);
	});

	it('Jan 25: the 3 × 5 at 165 after free text is back-off, the 165/190/210 sets are not', () => {
		expect(squatDay.map((s) => s.backOff === true)).toEqual([false, false, false, true, true, true]);
	});

	it('the step title stays "Lift · n of m" counted within the back-off group (rules out "Back-off · 1 of 3", or "4 of 6" across the block)', () => {
		expect(pressDay.slice(3, 6).map(stepTitle)).toEqual(['Shoulder press · 1 of 3', 'Shoulder press · 2 of 3', 'Shoulder press · 3 of 3']);
		expect(squatDay.slice(3).map(stepTitle)).toEqual(['Back squat · 1 of 3', 'Back squat · 2 of 3', 'Back squat · 3 of 3']);
	});
});
