import { describe, expect, it } from 'vitest';
import { AwayRecord, awayOn, maxAwayDays, whereabouts, withAway } from './away.ts';
import type { Location } from './plan.ts';

let n = 0;
const stay = (from: string, to: string, place: Location, loggedAt: string, extra: Partial<AwayRecord> = {}): AwayRecord => ({
	kind: 'away',
	id: `01938a5e-0000-7000-8000-${String(900 + ++n).padStart(12, '0')}`,
	from,
	to,
	place,
	loggedAt,
	deviceId: 'phone',
	revision: 1,
	...extra
});

// why: a hotel run over Wed Dec 16 to Fri Dec 18, then a one-day Home logged later for Thu Dec 17
const hotelRun = stay('2026-12-16', '2026-12-18', 'hotel', '2026-12-14T08:00:00.000-07:00');
const homeThursday = stay('2026-12-17', '2026-12-17', 'home', '2026-12-14T09:00:00.000-07:00');

describe('claim 4: overlapping stays, the latest logged wins per date', () => {
	it('a one-day Home logged inside a hotel run makes that day home and leaves the run on the other days (rules out the earliest or the longest stay winning)', () => {
		const records = [homeThursday, hotelRun];
		expect(awayOn(records, '2026-12-16')?.place).toBe('hotel');
		expect(awayOn(records, '2026-12-17')?.place).toBe('home');
		expect(awayOn(records, '2026-12-18')?.place).toBe('hotel');
		expect(awayOn(records, '2026-12-19')).toBeUndefined();
	});

	it('the latest is by when it was logged, not by the order records arrive (rules out last-in-array wins)', () => {
		expect(awayOn([homeThursday, hotelRun], '2026-12-17')?.place).toBe('home');
		expect(awayOn([hotelRun, homeThursday], '2026-12-17')?.place).toBe('home');
	});

	it('a removed stay covers nothing (rules out a tombstone still winning its dates)', () => {
		const removed = { ...homeThursday, revision: 2, deletedAt: '2026-12-14T10:00:00.000-07:00' };
		expect(awayOn([hotelRun, removed], '2026-12-17')?.place).toBe('hotel');
	});
});

describe('claim 4: a range ends on or after it starts', () => {
	it('a stay that ends before it starts is refused; a one-day stay is fine (rules out an unchecked from/to)', () => {
		expect(AwayRecord.safeParse(stay('2026-12-18', '2026-12-16', 'hotel', '2026-12-14T08:00:00.000-07:00')).success).toBe(false);
		expect(AwayRecord.safeParse(stay('2026-12-16', '2026-12-16', 'hotel', '2026-12-14T08:00:00.000-07:00')).success).toBe(true);
	});

	it('the longest stay is 92 days (rules out a quarter written as 90 or a season as 100)', () => {
		expect(maxAwayDays).toBe(92);
	});

	it('a stay longer than 92 days reaches the coach as at most 92 days (rules out a typo filling the coach calendar for a year)', () => {
		const year = stay('2027-01-01', '2027-12-31', 'hotel', '2026-12-14T08:00:00.000-07:00');
		expect(Object.keys(withAway({}, [year]))).toHaveLength(92);
	});
});

describe('claim 2: a stay or a session planned away is away; home is nothing', () => {
	it('a session the coach planned at globo with no stay set is away at globo, set by the coach and not pending (rules out marking only app stays)', () => {
		expect(whereabouts([], '2026-12-10', { location: 'globo' })).toEqual({ place: 'globo', set: false, pending: false });
	});

	it('a home session with no stay, and a rest day with no stay, have no whereabouts (rules out drawing home as an exception)', () => {
		expect(whereabouts([], '2026-12-14', { location: 'home' })).toBeUndefined();
		expect(whereabouts([], '2026-12-13', undefined)).toBeUndefined();
	});

	it('a stay covers every day of its run (rules out only the first day)', () => {
		for (const date of ['2026-12-16', '2026-12-17', '2026-12-18']) expect(whereabouts([hotelRun], date, { location: 'home' })?.place, date).toBe('hotel');
	});
});

describe('claim 3: a stay that differs from the planned place is pending until the coach rewrites it', () => {
	it('a hotel stay on a home session is pending (rules out never flagging the mismatch)', () => {
		expect(whereabouts([hotelRun], '2026-12-16', { location: 'home' })).toEqual({ place: 'hotel', set: true, pending: true });
	});

	it('a hotel stay on a session the coach already moved to the hotel is not pending (rules out always flagging a set stay)', () => {
		expect(whereabouts([hotelRun], '2026-12-16', { location: 'hotel' })).toEqual({ place: 'hotel', set: true, pending: false });
	});

	it('a stay on a rest day has nothing to rewrite, so it is not pending (rules out flagging a day with no session)', () => {
		expect(whereabouts([hotelRun], '2026-12-16', undefined)?.pending).toBe(false);
	});
});
