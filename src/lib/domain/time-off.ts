import { z } from 'zod';
import { addDays, dateRange, monthDay, weekdayShort } from './calendar.ts';
import type { AwayRecord } from './away.ts';
import type { DayLog } from './log.ts';
import { isHardSession, type PlanSession } from './plan.ts';

const id = z.uuid({ version: 'v7' });
const note = z.string().min(1).max(500);
const stamp = { loggedAt: z.iso.datetime({ offset: true }), deviceId: z.string().min(1).max(64) };
const syncFields = { revision: z.int().positive(), deletedAt: z.iso.datetime({ offset: true }).optional() };

export const timeOffReasons = ['sick', 'hurt', 'travel', 'other_activity', 'unavailable'] as const;
export const TimeOffReason = z.enum(timeOffReasons);
export type TimeOffReason = z.infer<typeof TimeOffReason>;

export const timeOffLabels: Record<TimeOffReason, string> = {
	sick: 'Sick',
	hurt: 'Hurt',
	travel: 'Traveling',
	other_activity: 'Did something else',
	unavailable: 'Couldn’t make it'
};

export const gearChoices = ['none', 'shoes', 'gym'] as const;
export const Gear = z.enum(gearChoices);
export type Gear = z.infer<typeof Gear>;

export const gearLabels: Record<Gear, string> = { none: 'Nothing', shoes: 'Shoes', gym: 'A gym' };

export const TimeOff = z.strictObject({
	kind: z.literal('timeOff'),
	id,
	from: z.iso.date(),
	to: z.iso.date().optional(),
	reason: TimeOffReason,
	gear: Gear.optional(),
	note: note.optional(),
	...stamp
});
export type TimeOff = z.infer<typeof TimeOff>;

const inOrder = { message: 'time off ends on or after the day it starts' };
export const TimeOffRecord = TimeOff.extend(syncFields).refine((r) => r.to === undefined || r.to >= r.from, inOrder);
export type TimeOffRecord = z.infer<typeof TimeOffRecord>;

export const Activity = z.strictObject({
	kind: z.literal('activity'),
	id,
	date: z.iso.date(),
	name: z.string().min(1).max(40),
	minutes: z.int().positive().max(1440),
	rpe: z.int().min(1).max(10),
	note: note.optional(),
	...stamp
});
export type Activity = z.infer<typeof Activity>;

export const ActivityRecord = Activity.extend(syncFields);
export type ActivityRecord = z.infer<typeof ActivityRecord>;

export interface DayRecords {
	timeOff: readonly TimeOffRecord[];
	activities: readonly ActivityRecord[];
	away: readonly AwayRecord[];
}

export const activityLoad = (activity: Pick<Activity, 'minutes' | 'rpe'>) => activity.minutes * activity.rpe;

export function timeOffOn(records: readonly TimeOffRecord[], date: string): TimeOffRecord | undefined {
	return records
		.filter((r) => !r.deletedAt && r.from <= date && (r.to === undefined || r.to >= date))
		.toSorted((a, b) => Date.parse(a.loggedAt) - Date.parse(b.loggedAt))
		.at(-1);
}

export function activitiesOn(records: readonly ActivityRecord[], date: string): ActivityRecord[] {
	return records.filter((r) => !r.deletedAt && r.date === date);
}

export type DayState =
	| { kind: 'done' }
	| { kind: 'inProgress' }
	| { kind: 'off'; timeOff: TimeOffRecord }
	| { kind: 'notLogged' }
	| { kind: 'planned' }
	| { kind: 'rest' };

// why: DESIGN.md §4 Day, done is a saved session (even with blocks unlogged); anything logged short of a save is in progress, on any date
export function dayState(
	date: string,
	session: PlanSession | undefined,
	log: DayLog,
	timeOff: readonly TimeOffRecord[],
	today: string
): DayState {
	if (session && log.session) return { kind: 'done' };
	if (session && log.sets.length > 0) return { kind: 'inProgress' };
	const off = timeOffOn(timeOff, date);
	if (off) return { kind: 'off', timeOff: off };
	if (!session) return { kind: 'rest' };
	return { kind: date < today ? 'notLogged' : 'planned' };
}

const stateWords = { done: 'Done', inProgress: 'In progress', notLogged: 'Not logged' } as const;

export function stateLabel(state: DayState): string | undefined {
	if (state.kind === 'off') return timeOffLabels[state.timeOff.reason];
	return state.kind === 'planned' || state.kind === 'rest' ? undefined : stateWords[state.kind];
}

export function timeOffSpan({ from, to }: Pick<TimeOff, 'from' | 'to'>): string {
	if (to === undefined) return `since ${weekdayShort(from)} ${monthDay(from)}`;
	return from === to ? `${weekdayShort(from)} ${monthDay(from)}` : dateRange(from, to);
}

export type Ending = { kind: 'to'; to: string } | { kind: 'remove' };

export function backOn(timeOff: Pick<TimeOff, 'from'>, today: string): Ending {
	return timeOff.from >= today ? { kind: 'remove' } : { kind: 'to', to: addDays(today, -1) };
}

export const hardDay = (session: PlanSession | undefined, activities: readonly Pick<Activity, 'rpe'>[]) =>
	(session !== undefined && isHardSession(session)) || activities.some((a) => a.rpe >= 7);
