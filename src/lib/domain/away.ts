import { z } from 'zod';
import { addDays } from './calendar.ts';
import type { LocationCalendar } from './locations.ts';
import { Location } from './plan.ts';

const stamp = { id: z.uuid({ version: 'v7' }), loggedAt: z.iso.datetime({ offset: true }), deviceId: z.string().min(1).max(64) };
const syncFields = { revision: z.int().positive(), deletedAt: z.iso.datetime({ offset: true }).optional() };

// why: where the athlete will be is a fact they set (DESIGN.md §2); the coach reads it and decides the training
export const Away = z.strictObject({
	kind: z.literal('away'),
	from: z.iso.date(),
	to: z.iso.date(),
	place: Location,
	...stamp
});
export type Away = z.infer<typeof Away>;

// why: a stay is at most a season; a longer range is a typo, and the coach's calendar would carry every day of it
export const maxAwayDays = 92;

const inOrder = { message: 'a stay away ends on or after the day it starts' };
const notTooLong = { message: `a stay away lasts at most ${maxAwayDays} days` };
export const AwayRecord = Away.extend(syncFields)
	.refine((r) => r.to >= r.from, inOrder)
	.refine((r) => r.to <= addDays(r.from, maxAwayDays - 1), notTooLong);
export type AwayRecord = z.infer<typeof AwayRecord>;

export { awayOn, placeName, places, whereabouts, type Whereabouts } from './where.ts';
import { awayOn } from './where.ts';

export function calendarDates(records: readonly AwayRecord[]): string[] {
	const dates = new Set<string>();
	for (const r of records) {
		if (r.deletedAt) continue;
		for (let date = r.from, n = 0; date <= r.to && n < maxAwayDays; date = addDays(date, 1), n++) dates.add(date);
	}
	return [...dates].toSorted();
}

// why: the app's record wins on every date it covers; a date set back to home leaves the calendar, whose default is home. A single place no stay covers came from one since removed or shortened, so it goes; a choice of places can only have been written by hand, and stays
export function withAway(calendar: LocationCalendar, records: readonly AwayRecord[]): LocationCalendar {
	const covered = calendarDates(records);
	const kept = Object.entries(calendar).filter(([date, choice]) => Array.isArray(choice) && !covered.includes(date));
	const set = covered.flatMap((date) => {
		const place = awayOn(records, date)?.place;
		return place && place !== 'home' ? [[date, place] as const] : [];
	});
	return Object.fromEntries([...kept, ...set].toSorted(([a], [b]) => a.localeCompare(b)));
}
