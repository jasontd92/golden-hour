import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { addDays } from '#lib/domain/calendar.ts';
import { decide, type DecideInput, type Decision } from '#lib/domain/coach-decide.ts';
import { LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import { planSessions } from '#lib/domain/schedule.ts';
import { handledFingerprints, isNight, liftsToKeep, localDate, type DecisionRecord } from './coach-tick.ts';

// why: real data, production records pulled 2026-12-15 (deviceId stripped), generated weeks 2 to 4, the coach's week 2 and the calendar of that day
const fixture = (name: string) => JSON.parse(readFileSync(new URL(`fixtures/coach-tick/${name}`, import.meta.url), 'utf8'));
const records: AnyRecord[] = (fixture('records-2026-12-15.json') as object[]).map((r) => ({ ...r, deviceId: 'fixture' }) as AnyRecord);
const calendar = LocationCalendar.parse(fixture('locations.json'));
const week = (name: string) => PlanWeek.parse(fixture(name));
const recordDate = (r: AnyRecord) => ('sessionDate' in r ? r.sessionDate : 'date' in r ? r.date : 'from' in r ? r.from : '');

// why: Thursday 12-10 of the coach's week 2 is a press day the athlete had off; since 2026-12-20 such a day is asked about, so by week 3 production's log would hold this answer (the decision the 12-09 test below makes)
const answered = ['rewrite-days|w2|off:2026-12-10=other_activity'];

const livePlan = planSessions([week('coach-week-02.json'), week('plan-week-03.json'), week('plan-week-04.json')]);
const live = (today: string, over: Partial<DecideInput> = {}): DecideInput => ({
	today,
	blockStart: '2026-11-30',
	plan: livePlan,
	coachWeeks: [2],
	records,
	calendar,
	handled: answered,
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
		const out = decide(live('2026-12-09', { records: recordOf1209Evening, handled: [] }));
		expect(out).toHaveLength(1);
		expect(out[0]!.fingerprint, 'the answer the later days are given').toBe(answered[0]);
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
		expect(out[0]!.signals).toEqual([{ kind: 'awayUnplanned', dates: ['2026-12-08', '2026-12-09', '2026-12-10'], places: ['globo+outdoor', 'globo+outdoor', 'globo+outdoor'] }]);
	});

	it('on 2026-12-05, the Friday deadlift the athlete marked off the evening before goes to the judge, for the Saturday left, and the Thursday off with no main lift does not; the real stay in week 2 is asked about too, only when that week was written without it (rules out raising neither day off or both, or a stay that waits for Monday)', () => {
		const asOf = records.filter((r) => recordDate(r) <= '2026-12-04');
		const on = (week2: string) => decide(live('2026-12-05', { plan: planSessions([week('plan-week-01.json'), week(week2)]), records: asOf, handled: ['rewrite-week|w2|next:2'] }));
		const missed = expect.objectContaining({ action: 'rewrite-days', week: 1, from: '2026-12-05', signals: [{ kind: 'missedMainLift', days: [{ date: '2026-12-04', lifts: ['deadlift'], reason: 'unavailable' }] }] }) as unknown;
		const stay = ['2026-12-08', '2026-12-09', '2026-12-10'];
		expect(on('coach-week-02.json'), 'week 2 written for the stay').toEqual([missed]);
		expect(on('plan-week-02.json'), 'week 2 written all at home').toEqual([missed, expect.objectContaining({ action: 'rewrite-days', week: 2, from: '2026-12-07', signals: [{ kind: 'awayUnplanned', dates: stay, places: stay.map(() => 'globo+outdoor') }] })]);
	});

	it('on 2026-12-15, with no answer logged, the press missed on 12-10 is still raised, and only it (rules out the quiet days above passing because last week is never looked at)', () => {
		expect(decide(live('2026-12-15', { handled: [] })).map((d) => d.fingerprint)).toEqual(['rewrite-days|w3|missed:2026-12-10=other_activity']);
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
	it('two questions that share one day count its tries together, and the day tried once is still open (rules out counting whole fingerprints, where each new neighbour buys two more tries)', () => {
		const one = 'rewrite-days|w3|off:2026-12-17=sick';
		const both = 'rewrite-days|w3|off:2026-12-17=sick,2026-12-18=sick';
		expect(handledFingerprints([rec(one, 'failed')])).toEqual([]);
		const handled = handledFingerprints([rec(one, 'failed'), rec(both, 'failed')]).join('|');
		expect(handled).toContain('2026-12-17=sick');
		expect(handled).not.toContain('2026-12-18');
	});
	it('a write refused twice is handled, and the days off and missed lifts that went with it are not (rules out handling the whole fingerprint)', () => {
		const write: DecisionRecord = { ...rec('rewrite-week|w4|missed:2026-12-18=sick|next:4|off:2026-12-22=sick', 'failed'), action: 'rewrite-week', week: 4 };
		const handled = handledFingerprints([write, write]).join('|');
		expect(handled).toContain('next:4');
		expect(handled).not.toMatch(/2026-12-(18|22)/);
		expect(handledFingerprints([write, { ...write, outcome: 'applied' }]).join('|')).toMatch(/2026-12-18.*2026-12-22/);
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

describe('claim 7: a revision must keep the lifts missed in its own week, never those carried from the week before', () => {
	const decision = (week: number, from: string, dates: [string, 'back_squat' | 'deadlift'][]): Decision => ({ action: 'rewrite-days', week, from, signals: [{ kind: 'missedMainLift', days: dates.map(([date, lift]) => ({ date, lifts: [lift], reason: 'sick' })) }], note: '', fingerprint: 'fp' });
	it('week 3 asked about a deadlift missed in week 2 and a squat missed on its own Monday keeps only the squat (rules out demanding every missed lift, or none)', () => {
		expect(liftsToKeep(decision(3, '2026-12-15', [['2026-12-11', 'deadlift'], ['2026-12-14', 'back_squat']]), '2026-12-14')).toEqual(['back_squat']);
	});
	it('the retest week asked about the deadlift missed the Friday before keeps nothing (rules out a demand that week cannot meet)', () => {
		expect(liftsToKeep(decision(12, '2027-02-15', [['2027-02-12', 'deadlift']]), '2027-02-15')).toEqual([]);
	});
});

// why: GitHub started this job 4 to 8 hours late, so what matters is the moment it starts, in the athlete's zone, not the time in the cron line
describe('claim 10: only a start between 00:00 and 05:00 where the athlete is acts, and the schedule always gives one', () => {
	const denver = 'America/Denver';
	it.each([
		['winter', '2026-12-18T06:59:59Z', '2026-12-18T07:00:00Z', '2026-12-18T11:59:59Z', '2026-12-18T12:00:00Z'],
		['summer', '2027-07-01T05:59:59Z', '2027-07-01T06:00:00Z', '2027-07-01T10:59:59Z', '2027-07-01T11:00:00Z'],
		['the day clocks go forward', '2027-03-14T06:59:59Z', '2027-03-14T07:00:00Z', '2027-03-14T10:59:59Z', '2027-03-14T11:00:00Z'],
		['the day clocks go back', '2027-11-07T05:59:59Z', '2027-11-07T06:00:00Z', '2027-11-07T11:59:59Z', '2027-11-07T12:00:00Z']
	])('%s: closed at 23:59:59, open from 00:00:00 to 04:59:59, closed at 05:00:00 (rules out fixed UTC hours, midnight read as 24, or a window that includes 05:00)', (_, before, first, last, after) => {
		expect([before, first, last, after].map((at) => isNight(denver, new Date(at)))).toEqual([false, true, true, false]);
	});
	it('the zone is the athlete\'s: at 07:30 UTC it is night in Denver and not in Tokyo (rules out the runner\'s own clock)', () => {
		const at = new Date('2026-12-18T07:30:00Z');
		expect([isNight(denver, at), isNight('Asia/Tokyo', at)]).toEqual([true, false]);
	});

	const { on } = parse(readFileSync('.github/workflows/coach-tick.yml', 'utf8')) as { on: { schedule: { cron: string }[] } };
	const asked = on.schedule.flatMap(({ cron }) => {
		const [minute, hours, ...days] = cron.split(' ');
		expect(days, 'every day of the year').toEqual(['*', '*', '*']);
		return hours!.split(',').flatMap((part) => {
			const [from, to = from] = part.split('-').map(Number);
			return Array.from({ length: to! - from! + 1 }, (_, i) => (from! + i) * 60 + Number(minute));
		});
	});
	it('however late GitHub starts it, from on time to 12 hours, some start falls in every night of winter, summer and both clock changes (rules out the old single 13:00 UTC, or hours that miss the night in one season)', () => {
		// why: building a date formatter is the cost here, so each instant is judged once, and a night tries the starts nearest its middle first; a night called missed has tried them all
		const judged = new Map<number, string | undefined>();
		const nightOf = (start: number) => {
			if (!judged.has(start)) judged.set(start, isNight(denver, new Date(start)) ? localDate(denver, new Date(start)) : undefined);
			return judged.get(start);
		};
		const missed: string[] = [];
		let checked = 0;
		for (const first of ['2026-12-18', '2027-07-01', '2027-03-12', '2027-11-05']) {
			const onTime = [-1, 0, 1, 2, 3, 4, 5].flatMap((day) => asked.map((minute) => Date.parse(`${addDays(first, day)}T00:00:00Z`) + minute * 60_000));
			for (let late = 0; late <= 12 * 60; late += 5) {
				const starts = onTime.map((at) => at + late * 60_000);
				for (let day = 0; day < 5; day++) {
					const date = addDays(first, day);
					const middle = Date.parse(`${date}T09:00:00Z`);
					checked++;
					if (!starts.toSorted((a, b) => Math.abs(a - middle) - Math.abs(b - middle)).some((start) => nightOf(start) === date)) missed.push(`${date}, ${late} min late`);
				}
			}
		}
		expect(checked, 'four seasons, 145 delays, five nights').toBe(4 * 145 * 5);
		expect(missed.slice(0, 5)).toEqual([]);
	});
});
