import { z } from 'zod';
import { addDays } from './calendar.ts';

export const evolutionNumber = 5;
export const evolutionWeeks = 13;

export const mainLifts = ['back_squat', 'shoulder_press', 'deadlift'] as const;
export const MainLift = z.enum(mainLifts);
export type MainLift = z.infer<typeof MainLift>;

export const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type Weekday = (typeof weekdays)[number];
export const dayFocus = ['Squat', 'Press', 'Hard run', 'Easy run', 'Deadlift', 'Long run'] as const;

export const sessionDate = (firstMonday: string, week: number, day: Weekday) =>
	addDays(firstMonday, (week - 1) * 7 + weekdays.indexOf(day));

export const sessionId = (week: number, day: Weekday) => `evo${evolutionNumber}-w${String(week).padStart(2, '0')}-${day}`;

export type Phase = 'Leader' | 'Max test' | 'Anchor' | 'Deload' | 'Retest';

export function phaseName(week: number): Phase {
	if (week === 7) return 'Max test';
	if (week === 11) return 'Deload';
	if (week > 11) return 'Retest';
	return week < 7 ? 'Leader' : 'Anchor';
}

const measured = z.number().nonnegative().nullable();
const perLift = <T extends z.ZodType>(value: T) => z.strictObject({ squat: value, press: value, dl: value });

export const PlanInputs = z.strictObject({
	firstMonday: z.iso.date(),
	maxes: perLift(z.number().positive()),
	run10kSeconds: z.number().positive(),
	run400Seconds: z.number().positive(),
	run400Week8Seconds: measured,
	mileSeconds: measured,
	pullUps: z.int().positive(),
	graceSeconds: z.number().positive(),
	bike2MileSeconds: z.number().positive(),
	fightGoneBad: z.int().positive(),
	cleanAndJerk: measured,
	handstandPushUps: measured,
	ringDips: measured,
	lSitSeconds: measured,
	missedRepInCycle1: perLift(z.boolean()),
	missedRepInCycle2: perLift(z.boolean()),
	testReps: perLift(z.union([measured, z.literal('skipped')])),
	bestPrSet: perLift(z.strictObject({ load: z.number().positive(), reps: z.int().positive() }).nullable()),
	returnTrainingMax: perLift(z.strictObject({ cycle: z.union([z.literal(1), z.literal(2), z.literal(3)]), pounds: z.number().positive() }).nullable())
});
export type PlanInputs = z.infer<typeof PlanInputs>;
