import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decide, type DecideInput } from '#lib/domain/coach-decide.ts';
import { LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import { planSessions } from '#lib/domain/schedule.ts';
import { handledFingerprints, localDate, type DecisionRecord } from './coach-tick.ts';

// why: real data, production records pulled 2026-12-15 (deviceId stripped), generated weeks 2 to 4, the coach's week 2 and the calendar of that day
const fixture = (name: string) => JSON.parse(readFileSync(new URL(`fixtures/coach-tick/${name}`, import.meta.url), 'utf8'));
const records: AnyRecord[] = (fixture('records-2026-12-15.json') as object[]).map((r) => ({ ...r, deviceId: 'fixture' }) as AnyRecord);
const calendar = LocationCalendar.parse(fixture('locations.json'));
const week = (name: string) => PlanWeek.parse(fixture(name));
const recordDate = (r: AnyRecord) => ('sessionDate' in r ? r.sessionDate : 'date' in r ? r.date : 'from' in r ? r.from : '');

const livePlan = planSessions([week('coach-week-02.json'), week('plan-week-03.json'), week('plan-week-04.json')]);
const live = (today: string, over: Partial<DecideInput> = {}): DecideInput => ({
	today,
	blockStart: '2026-11-30',
	plan: livePlan,
	coachWeeks: [2],
	records,
	calendar,
	handled: [],
	...over
});

describe('real record, 2026-12-15 pull', () => {
	it('on 2026-12-15 nothing is due (rules out a tick that spends a model call on a normal Tuesday)', () => {
		expect(decide(live('2026-12-15'))).toEqual([]);
	});

	it('on 2026-12-18 (Friday of week 3) week 4 is unwritten: exactly one rewrite-week for week 4', () => {
		const out = decide(live('2026-12-18'));
		expect(out).toEqual([expect.objectContaining({ action: 'rewrite-week', week: 4 })]);
	});

	it('on 2026-12-09, with other_activity time off already recorded for 12-10, decides rewrite-days for week 2 from 12-10', () => {
		const recordOf1209Evening = records.filter((r) => recordDate(r) <= '2026-12-09' || (r as { kind?: string }).kind === 'timeOff');
		const out = decide(live('2026-12-09', { records: recordOf1209Evening }));
		expect(out).toHaveLength(1);
		expect(out[0]).toMatchObject({ action: 'rewrite-days', week: 2, from: '2026-12-10' });
		expect(out[0]!.signals).toEqual([{ kind: 'timeOffAhead', days: [{ date: '2026-12-10', reason: 'other_activity' }] }]);
		expect(out[0]!.action === 'rewrite-days' && out[0]!.note).toContain('2026-12-10');
	});

	it('on 2026-12-08, before the coach rewrote week 2, the generated all-home plan clashes with the globo/outdoor stay: rewrite-days from 12-08 naming 12-08 to 12-10', () => {
		const plan = planSessions([week('plan-week-02.json'), week('plan-week-03.json')]);
		const asOf = records.filter((r) => recordDate(r) <= '2026-12-07');
		const out = decide(live('2026-12-08', { plan, coachWeeks: [], records: asOf }));
		expect(out).toHaveLength(1);
		expect(out[0]).toMatchObject({ action: 'rewrite-days', week: 2, from: '2026-12-08' });
		expect(out[0]!.signals).toEqual([{ kind: 'awayUnplanned', dates: ['2026-12-08', '2026-12-09', '2026-12-10'] }]);
	});

	it('the coach rewrite of week 2 closes the away gap: the same day with the live plan decides nothing', () => {
		const asOf = records.filter((r) => recordDate(r) <= '2026-12-07');
		expect(decide(live('2026-12-08', { records: asOf }))).toEqual([]);
	});
});

describe('claim 5: handledFingerprints', () => {
	const rec = (fingerprint: string, outcome: DecisionRecord['outcome']): DecisionRecord => ({
		at: '2026-12-15T12:00:00.000Z',
		today: '2026-12-15',
		fingerprint,
		action: 'rewrite-days',
		week: 3,
		from: '2026-12-15',
		signals: [],
		model: 'test',
		outcome,
		costUsd: 0,
		seconds: 0
	});
	it('includes every applied fingerprint', () => {
		expect(handledFingerprints([rec('a', 'applied'), rec('b', 'applied')]).toSorted()).toEqual(['a', 'b']);
	});
	it('a single failure is retried, so it is not handled (rules out treating any logged decision as handled)', () => {
		expect(handledFingerprints([rec('a', 'failed')])).toEqual([]);
	});
	it('a second failure of the same fingerprint stops it (rules out retrying forever)', () => {
		expect(handledFingerprints([rec('a', 'failed'), rec('a', 'failed')])).toEqual(['a']);
	});
	it('failures count per fingerprint, not in total (rules out a global failure counter)', () => {
		expect(handledFingerprints([rec('a', 'failed'), rec('b', 'failed')])).toEqual([]);
	});
	it('a failure followed by success is handled', () => {
		expect(handledFingerprints([rec('a', 'failed'), rec('a', 'applied')])).toEqual(['a']);
	});
	it('an empty log handles nothing', () => {
		expect(handledFingerprints([])).toEqual([]);
	});
});

describe('claim 8: localDate is the calendar date in the given IANA zone', () => {
	it('2026-12-16T03:00Z is still 2026-12-15 in Los Angeles (rules out the UTC date)', () => {
		expect(localDate('America/Los_Angeles', new Date('2026-12-16T03:00:00Z'))).toBe('2026-12-15');
	});
	it('the same instant is 2026-12-16 in UTC and in Tokyo, as YYYY-MM-DD', () => {
		expect(localDate('UTC', new Date('2026-12-16T03:00:00Z'))).toBe('2026-12-16');
		expect(localDate('Asia/Tokyo', new Date('2026-12-15T20:00:00Z'))).toBe('2026-12-16');
	});
	it('the real late-evening log time 2026-12-16T00:37Z is 2026-12-15 in Los Angeles', () => {
		expect(localDate('America/Los_Angeles', new Date('2026-12-16T00:37:44.246Z'))).toBe('2026-12-15');
	});
});
