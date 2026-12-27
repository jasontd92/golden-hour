import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays } from './calendar.ts';
import { changeNote, decide, weekOf, type DecideInput, type Decision, type Signal } from './coach-decide.ts';
import type { LocationCalendar } from './locations.ts';
import type { AnyRecord } from './log.ts';
import { PlanWeek, type PlanSession } from './plan.ts';
import { planSessions } from './schedule.ts';
import type { TimeOffReason } from './time-off.ts';

// why: real weeks 3 and 4, all at home; week 3 has main lifts Mon 12-14, Tue 12-15, Fri 12-18, none Wed, Thu, Sat, and rests Sun 12-20
const week = (name: string) => PlanWeek.parse(JSON.parse(readFileSync(new URL(`../../../scripts/fixtures/coach-tick/${name}`, import.meta.url), 'utf8')));
const realPlan: PlanSession[] = planSessions([week('plan-week-03.json'), week('plan-week-04.json')]);

const blockStart = '2026-11-30';
let n = 0;
const uuid = () => `01a2a000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const stamp = () => ({ id: uuid(), loggedAt: '2026-12-01T00:00:00.000Z', deviceId: 'fixture', revision: 1 });

const saved = (date: string): AnyRecord => ({ kind: 'session', sessionDate: date, ...stamp() }) as AnyRecord;
const set = (date: string): AnyRecord =>
	({ sessionDate: date, blockIndex: 0, prescriptionIndex: 0, setIndex: 0, movement: 'back_squat', load: 135, reps: 5, ...stamp() }) as AnyRecord;
const off = (from: string, to: string, reason: TimeOffReason = 'sick'): AnyRecord => ({ kind: 'timeOff', from, to, reason, ...stamp() }) as AnyRecord;
const doneBefore = (today: string, except: string[] = []) =>
	realPlan.filter((s) => s.date < today && !except.includes(s.date)).map((s) => saved(s.date));

const input = (over: Partial<DecideInput> & { today: string }): DecideInput => ({
	blockStart,
	plan: realPlan,
	coachWeeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
	records: doneBefore(over.today),
	calendar: {},
	handled: [],
	...over
});
const kinds = (d: Decision) => d.signals.map((s) => s.kind);
const signal = <K extends Signal['kind']>(d: Decision | undefined, kind: K) => d?.signals.find((s): s is Extract<Signal, { kind: K }> => s.kind === kind);

describe('claim 1: weekly floor, from Friday of week N the unwritten week N+1 is written once', () => {
	const unwritten4 = [1, 2, 3];
	it('on Friday of week 3 with week 4 unwritten, decides exactly one rewrite-week for week 4 (rules out N instead of N+1, or a rewrite-days)', () => {
		const out = decide(input({ today: '2026-12-18', coachWeeks: unwritten4 }));
		expect(out).toHaveLength(1);
		expect(out[0]).toMatchObject({ action: 'rewrite-week', week: 4 });
		expect(kinds(out[0]!)).toEqual(['nextWeekUnwritten']);
	});
	it('stays due on Saturday and Sunday of week 3 (rules out firing only on the Friday itself)', () => {
		for (const today of ['2026-12-19', '2026-12-20']) {
			const out = decide(input({ today, coachWeeks: unwritten4 })).filter((d) => d.action === 'rewrite-week');
			expect(out, today).toEqual([expect.objectContaining({ week: 4 })]);
		}
	});
	it('is not due Monday through Thursday of week 3 (rules out writing next week as soon as it is missing)', () => {
		for (const today of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']) {
			expect(decide(input({ today, coachWeeks: unwritten4 })).filter((d) => d.action === 'rewrite-week'), today).toEqual([]);
		}
	});
	it('is not due once the coach has written week N+1 (rules out ignoring coachWeeks)', () => {
		expect(decide(input({ today: '2026-12-18', coachWeeks: [4] }))).toEqual([]);
	});
	it('looks only at N+1: an unwritten week N+2 is not due on Friday of week N (rules out writing every missing week)', () => {
		expect(decide(input({ today: '2026-12-18', coachWeeks: [1, 2, 3, 4] }))).toEqual([]);
	});
	it('fires for week 13 from Friday of week 12, but never in week 13 (rules out asking for a week 14)', () => {
		expect(decide(input({ today: '2027-02-19', plan: [], records: [], coachWeeks: [] }))).toEqual([expect.objectContaining({ action: 'rewrite-week', week: 13 })]);
		for (const today of ['2027-02-26', '2027-02-27', '2027-02-28']) expect(decide(input({ today, plan: [], records: [], coachWeeks: [] })), today).toEqual([]);
	});
});

describe('claim 2: a planned session the calendar does not allow, from today on, in the current week', () => {
	it('a session planned at home on a globo-only day decides rewrite-days for this week from today, naming that date', () => {
		const out = decide(input({ today: '2026-12-16', calendar: { '2026-12-17': 'globo' } }));
		expect(out).toHaveLength(1);
		expect(out[0]).toMatchObject({ action: 'rewrite-days', week: 3, from: '2026-12-16' });
		expect(signal(out[0], 'awayUnplanned')?.dates).toEqual(['2026-12-17']);
	});
	it('starts at the first open day: today already done moves "from" to tomorrow (rules out from = today or from = the away date)', () => {
		const records = [...doneBefore('2026-12-16'), saved('2026-12-16')];
		const out = decide(input({ today: '2026-12-16', records, calendar: { '2026-12-18': 'globo' } }));
		expect(out).toEqual([expect.objectContaining({ action: 'rewrite-days', week: 3, from: '2026-12-17' })]);
	});
	it('a day in progress (sets logged, no save) is not open either (rules out treating only saved sessions as closed)', () => {
		const records = [...doneBefore('2026-12-16'), set('2026-12-16')];
		const out = decide(input({ today: '2026-12-16', records, calendar: { '2026-12-18': 'globo' } }));
		expect(out).toEqual([expect.objectContaining({ action: 'rewrite-days', from: '2026-12-17' })]);
	});
	it('days before today never count (rules out scanning the whole week)', () => {
		expect(decide(input({ today: '2026-12-16', calendar: { '2026-12-14': 'globo', '2026-12-15': 'globo' } }))).toEqual([]);
	});
	it('only the dates from today on are named when the stay spans today', () => {
		const calendar: LocationCalendar = { '2026-12-15': 'globo', '2026-12-16': 'globo', '2026-12-17': 'globo' };
		const out = decide(input({ today: '2026-12-16', calendar }));
		expect(signal(out[0], 'awayUnplanned')?.dates).toEqual(['2026-12-16', '2026-12-17']);
	});
	it('a mismatch next week is no reason to rewrite this one (rules out scanning the whole plan for one week)', () => {
		expect(decide(input({ today: '2026-12-16', calendar: { '2026-12-22': 'globo' } })).filter((d) => d.week === 3)).toEqual([]);
	});
	it('a session the coach moved to Sunday is still this week (rules out a week that ends on Saturday)', () => {
		const plan = realPlan.map((s) => (s.date === '2026-12-19' ? { ...s, date: '2026-12-20' } : s));
		const out = decide(input({ today: '2026-12-16', plan, calendar: { '2026-12-20': 'globo' } }));
		expect(signal(out[0], 'awayUnplanned')?.dates).toEqual(['2026-12-20']);
	});
	it('an away day with no session (Sunday rest) does not fire (rules out checking the calendar instead of the plan)', () => {
		expect(decide(input({ today: '2026-12-16', calendar: { '2026-12-20': 'globo' } }))).toEqual([]);
	});
	it('a day whose choices include the planned location does not fire (rules out comparing only the first choice)', () => {
		expect(decide(input({ today: '2026-12-16', calendar: { '2026-12-17': ['globo', 'home'] } }))).toEqual([]);
	});
});

describe('a trip in a next week already written is asked about that night, as a rewrite of that week', () => {
	const week3 = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays('2026-12-14', i));
	const trip: LocationCalendar = { '2026-12-22': 'globo', '2026-12-23': 'rec' };
	const raised = (over: Partial<DecideInput> & { today: string }) =>
		decide(input(over)).flatMap((d) => {
			const s = signal(d, 'awayUnplanned');
			return s ? [{ week: d.week, dates: s.dates, places: s.places }] : [];
		});

	it('on every night of week 3, one rewrite of week 4 from its Monday names the two days away, their places, and no day that fits (rules out waiting for Monday, asking only from Friday, or naming the whole week)', () => {
		for (const today of week3) {
			const out = decide(input({ today, calendar: trip }));
			expect(out, today).toEqual([expect.objectContaining({ action: 'rewrite-days', week: 4, from: '2026-12-21', signals: [{ kind: 'awayUnplanned', dates: ['2026-12-22', '2026-12-23'], places: ['globo', 'rec'] }] })]);
			expect(out[0]!.note, today).toContain('2026-12-22, 2026-12-23');
		}
	});
	it('a trip the week was written for, then cancelled or moved, names each day that no longer fits with where the athlete will be (rules out reading the calendar alone, where a cancelled day has no entry)', () => {
		const plan = realPlan.map((s) => (s.date in trip ? { ...s, location: 'globo' as const } : s));
		expect(raised({ today: '2026-12-19', plan, calendar: { '2026-12-22': 'globo', '2026-12-23': 'globo' } })).toEqual([]);
		expect(raised({ today: '2026-12-19', plan, calendar: {} })).toEqual([{ week: 4, dates: ['2026-12-22', '2026-12-23'], places: ['home', 'home'] }]);
		expect(raised({ today: '2026-12-19', plan, calendar: { '2026-12-22': 'globo', '2026-12-23': 'hotel' } })).toEqual([{ week: 4, dates: ['2026-12-23'], places: ['hotel'] }]);
	});
	it('with week 4 unwritten, no night raises the trip, and from Friday the weekly write is the only decision (rules out a rewrite of a week nobody has written)', () => {
		for (const today of week3) {
			const out = decide(input({ today, calendar: trip, coachWeeks: [3] }));
			expect(out.map((d) => [d.action, d.week, kinds(d)]), today).toEqual(today >= '2026-12-18' ? [['rewrite-week', 4, ['nextWeekUnwritten']]] : []);
		}
	});
	it('in the week after next nothing is raised on any night, written or not (rules out checking every written week)', () => {
		for (const coachWeeks of [[2, 3, 4], [2, 3]])
			for (const today of week3.map((date) => addDays(date, -7))) expect(decide(input({ today, records: [], calendar: trip, coachWeeks })), `${today}, written ${coachWeeks.join()}`).toEqual([]);
	});
	it('once answered it is not asked again on any later night up to and after that Monday, even if the plan still does not fit; one day moved elsewhere is (rules out a key that holds the week it was asked in, or trusting the answer to have changed the plan)', () => {
		const handled = decide(input({ today: '2026-12-17', calendar: trip })).map((d) => d.fingerprint);
		expect(handled).toHaveLength(1);
		for (const today of [...week3.slice(3), '2026-12-21', '2026-12-22', '2026-12-23']) {
			expect(decide(input({ today, calendar: trip, handled })), today).toEqual([]);
			expect(raised({ today, calendar: { ...trip, '2026-12-23': 'hotel' }, handled }).map((s) => s.places?.at(-1)), today).toEqual(['hotel']);
		}
	});
	it('a trip across the weekend and a day off in each week are one question per week, each naming only its own days (rules out one question per change, or days of both weeks in one)', () => {
		const calendar: LocationCalendar = { '2026-12-19': 'globo', '2026-12-21': 'globo' };
		const records = [...doneBefore('2026-12-17'), off('2026-12-18', '2026-12-18'), off('2026-12-24', '2026-12-24')];
		expect(decide(input({ today: '2026-12-17', calendar, records })).map((d) => [d.action, d.week, signal(d, 'awayUnplanned')?.dates, signal(d, 'timeOffAhead')?.days.map((x) => x.date)])).toEqual([
			['rewrite-days', 3, ['2026-12-19'], ['2026-12-18']],
			['rewrite-days', 4, ['2026-12-21'], ['2026-12-24']]
		]);
	});
});

describe('claim 3: time off recorded on a planned day from today on', () => {
	it('time off on a later planned day decides rewrite-days for this week from today, naming the day and reason', () => {
		const records = [...doneBefore('2026-12-16'), off('2026-12-18', '2026-12-18', 'hurt')];
		const out = decide(input({ today: '2026-12-16', records }));
		expect(out).toHaveLength(1);
		expect(out[0]).toMatchObject({ action: 'rewrite-days', week: 3, from: '2026-12-16' });
		expect(signal(out[0], 'timeOffAhead')?.days).toEqual([{ date: '2026-12-18', reason: 'hurt' }]);
	});
	it('time off on today counts (rules out a strict "after today")', () => {
		const out = decide(input({ today: '2026-12-16', records: [...doneBefore('2026-12-16'), off('2026-12-16', '2026-12-16')] }));
		expect(signal(out[0], 'timeOffAhead')?.days.map((d) => d.date)).toEqual(['2026-12-16']);
	});
	it('time off on a past day with no main lift (Wed 12-16) decides nothing (rules out reacting to every time-off record)', () => {
		const records = [...doneBefore('2026-12-17', ['2026-12-16']), off('2026-12-16', '2026-12-16')];
		expect(decide(input({ today: '2026-12-17', records }))).toEqual([]);
	});
	it('a span that started in the past names only its days from today on', () => {
		const records = [saved('2026-12-14'), off('2026-12-15', '2026-12-17')];
		const out = decide(input({ today: '2026-12-16', records }));
		expect(signal(out[0], 'timeOffAhead')?.days.map((d) => d.date)).toEqual(['2026-12-16', '2026-12-17']);
	});
	it('time off on a rest day decides nothing (rules out ignoring whether a session was planned)', () => {
		expect(decide(input({ today: '2026-12-16', records: [...doneBefore('2026-12-16'), off('2026-12-20', '2026-12-20')] }))).toEqual([]);
	});
	it('a deleted time-off record decides nothing (rules out reading tombstones as live)', () => {
		const tomb = { ...(off('2026-12-18', '2026-12-18') as object), deletedAt: '2026-12-16T01:00:00.000Z', revision: 2 } as AnyRecord;
		expect(decide(input({ today: '2026-12-16', records: [...doneBefore('2026-12-16'), tomb] }))).toEqual([]);
	});
});

// why: until 2026-12-20 a blank main-lift day raised this and one marked off never did; the athlete reversed it ("maybe i did the day, but just hadn't logged yet"), so each test here that once left a day blank now marks it off
describe('claim 4: a main-lift day the athlete marked off goes to the judge at the next run, a blank one never does', () => {
	const markedOff = (today: string, date: string, reason: TimeOffReason = 'sick') => [...doneBefore(today, [date]), off(date, date, reason)];
	it('Tuesday 12-15 marked off, seen on Wednesday, decides rewrite-days for week 3 naming the day, its lift and the reason, in the signal and in the note (rules out a tick that still ignores days off behind it, or one that drops the reason)', () => {
		const out = decide(input({ today: '2026-12-16', records: markedOff('2026-12-16', '2026-12-15', 'hurt') }));
		expect(out).toHaveLength(1);
		expect(out[0]).toMatchObject({ action: 'rewrite-days', week: 3, from: '2026-12-16' });
		expect(out[0]!.signals).toEqual([{ kind: 'missedMainLift', days: [{ date: '2026-12-15', lifts: ['shoulder_press'], reason: 'hurt' }] }]);
		for (const word of ['2026-12-15', 'shoulder_press', 'hurt']) expect(out[0]!.note).toContain(word);
	});
	it('every blank main-lift day of the week, on every later day of it, decides nothing (rules out the old trigger, or one kept for days older than yesterday)', () => {
		for (const today of ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) expect(decide(input({ today, records: [] })), today).toEqual([]);
	});
	it('a blank day beside one marked off is not called missed (rules out one day off turning every unlogged day into a miss)', () => {
		const out = decide(input({ today: '2026-12-16', records: [off('2026-12-15', '2026-12-15')] }));
		expect(signal(out[0], 'missedMainLift')?.days.map((d) => d.date)).toEqual(['2026-12-15']);
		expect(out[0]!.note).not.toContain('2026-12-14');
	});
	it('Monday 12-14 marked off, seen Tuesday, counts as this week (rules out a week that starts after Monday)', () => {
		const out = decide(input({ today: '2026-12-15', records: markedOff('2026-12-15', '2026-12-14') }));
		expect(out).toEqual([expect.objectContaining({ action: 'rewrite-days', week: 3, from: '2026-12-15' })]);
		expect(signal(out[0], 'missedMainLift')?.days.map((d) => d.date)).toEqual(['2026-12-14']);
	});
	it('a main-lift day marked off on which sets were logged anyway is not missed (rules out reading the time-off record without the log)', () => {
		const records = [...markedOff('2026-12-16', '2026-12-15'), set('2026-12-15')];
		expect(decide(input({ today: '2026-12-16', records }))).toEqual([]);
	});
	it('a lift trained later the same week is not missed; planned later but blank, or trained only earlier, it still is (rules out ignoring the later session, or counting a session nobody logged)', () => {
		const squats = realPlan.find((s) => s.date === '2026-12-14')!;
		const plan = realPlan.map((s) => (s.date === '2026-12-16' ? { ...squats, date: s.date } : s));
		const days = (records: AnyRecord[]) => decide(input({ today: '2026-12-17', plan, records })).flatMap((d) => signal(d, 'missedMainLift')?.days ?? []).map((d) => d.date);
		expect(days([off('2026-12-14', '2026-12-14'), saved('2026-12-15'), saved('2026-12-16')])).toEqual([]);
		expect(days([off('2026-12-14', '2026-12-14'), saved('2026-12-15')])).toEqual(['2026-12-14']);
		expect(days([saved('2026-12-14'), saved('2026-12-15'), off('2026-12-16', '2026-12-16')])).toEqual(['2026-12-16']);
	});
	it('with no training day left in the week, the lift goes to next week: as a rewrite of it from its Monday if it is written, with its write if it is not (rules out dropping it, or rewriting a week that is over)', () => {
		const today = '2026-12-20';
		const records = markedOff(today, '2026-12-18', 'travel');
		const day = { date: '2026-12-18', lifts: ['deadlift'], reason: 'travel' };
		const rewrite = decide(input({ today, records }));
		expect(rewrite).toEqual([expect.objectContaining({ action: 'rewrite-days', week: 4, from: '2026-12-21', signals: [{ kind: 'missedMainLift', days: [day] }] })]);
		const write = decide(input({ today, records, coachWeeks: [1, 2, 3] }));
		expect(write).toEqual([expect.objectContaining({ action: 'rewrite-week', week: 4, signals: [{ kind: 'nextWeekUnwritten', week: 4 }, { kind: 'missedMainLift', days: [day] }] })]);
		for (const [d] of [rewrite, write]) for (const word of ['2026-12-18', 'deadlift', 'traveling']) expect(d!.note).toContain(word);
	});
	it('before Friday, with every day left marked off and next week unwritten, nothing is asked until Friday, and then every lift goes with the write (rules out an extra run for what the write will carry)', () => {
		const records = [saved('2026-12-14'), off('2026-12-15', '2026-12-19')];
		const at = (today: string) => decide(input({ today, records, coachWeeks: [1, 2, 3] }));
		for (const today of ['2026-12-15', '2026-12-16', '2026-12-17']) expect(at(today), today).toEqual([]);
		const [write, ...more] = at('2026-12-18');
		expect(more).toEqual([]);
		expect(write).toMatchObject({ action: 'rewrite-week', week: 4 });
		expect(signal(write, 'missedMainLift')?.days.map((d) => d.date)).toEqual(['2026-12-15', '2026-12-18']);
	});
	it('a day off today and a lift missed on Tuesday are one decision, each day named once (rules out today counted both as time off ahead and as missed)', () => {
		const plan = realPlan.filter((s) => s.date !== '2026-12-19');
		const records = [...plan.filter((s) => s.date < '2026-12-18' && s.date !== '2026-12-15').map((s) => saved(s.date)), off('2026-12-15', '2026-12-15'), off('2026-12-18', '2026-12-18')];
		const out = decide(input({ today: '2026-12-18', plan, records }));
		expect(out).toHaveLength(1);
		expect(signal(out[0], 'timeOffAhead')?.days.map((d) => d.date)).toEqual(['2026-12-18']);
		expect(signal(out[0], 'missedMainLift')?.days.map((d) => d.date)).toEqual(['2026-12-15']);
	});
	it('marked late: each main-lift day of week 3, marked off one to seven days after it, is asked about at that run; ten days late it is not (rules out looking only at the current week, or at every past day)', () => {
		for (const date of ['2026-12-14', '2026-12-15', '2026-12-18']) {
			for (let late = 1; late <= 7; late++) {
				const today = addDays(date, late);
				const days = decide(input({ today, records: markedOff(today, date) })).flatMap((d) => signal(d, 'missedMainLift')?.days ?? []);
				expect(days.map((d) => d.date), `${date} marked ${late} days late`).toEqual([date]);
			}
		}
		expect(decide(input({ today: '2026-12-28', records: markedOff('2026-12-28', '2026-12-18') }))).toEqual([]);
	});
	it('a lift missed last week may change nothing in this one, and the note says so only of a week the coach wrote (rules out a note that reads as an order to add the lift, or one promising that signed plan text passes unchanged)', () => {
		const late = (coachWeeks: number[]) => decide(input({ today: '2026-12-22', records: markedOff('2026-12-22', '2026-12-18'), coachWeeks }))[0]!.note;
		expect(late([3, 4])).toMatch(/leaving it as it is is a valid answer/);
		expect(late([3])).not.toMatch(/valid answer/);
		expect(decide(input({ today: '2026-12-16', records: markedOff('2026-12-16', '2026-12-15') }))[0]!.note).not.toMatch(/valid answer/);
	});
});

describe('claim 5: determinism and idempotency', () => {
	const busy = () => input({ today: '2026-12-18', coachWeeks: [1, 2, 3], records: [...doneBefore('2026-12-18'), off('2026-12-19', '2026-12-19')] });
	it('the same input gives the same decisions, fingerprints included', () => {
		const a = busy();
		expect(decide(a)).toEqual(decide(a));
		expect(decide(a)).toHaveLength(2);
	});
	it('record order does not change the decisions (rules out a fingerprint over the raw record order the server returns)', () => {
		const a = busy();
		expect(decide({ ...a, records: a.records.toReversed() })).toEqual(decide(a));
	});
	it('distinct decisions carry distinct fingerprints', () => {
		const [x, y] = decide(busy());
		expect(x!.fingerprint).not.toEqual(y!.fingerprint);
	});
	it('a decision whose fingerprint is handled is dropped, and only that one (rules out dropping all or none)', () => {
		const all = decide(busy());
		const week = all.find((d) => d.action === 'rewrite-week')!;
		const rest = decide({ ...busy(), handled: [week.fingerprint] });
		expect(rest).toEqual(all.filter((d) => d !== week));
	});
	it('a handled time-off decision stays handled the next day (rules out a fingerprint that includes today or from)', () => {
		const tuesday = input({ today: '2026-12-15', records: [...doneBefore('2026-12-15'), off('2026-12-17', '2026-12-17')] });
		const first = decide(tuesday);
		expect(first).toHaveLength(1);
		const wednesday = { ...tuesday, today: '2026-12-16', records: [...tuesday.records, saved('2026-12-15')], handled: [first[0]!.fingerprint] };
		expect(decide(wednesday)).toEqual([]);
	});
	it('a new fact changes the fingerprint, so a handled decision does not hide new time off', () => {
		const base = input({ today: '2026-12-15', records: [...doneBefore('2026-12-15'), off('2026-12-17', '2026-12-17')] });
		const handled = decide(base).map((d) => d.fingerprint);
		const more = decide({ ...base, records: [...base.records, off('2026-12-19', '2026-12-19')], handled });
		expect(more).toHaveLength(1);
		expect(signal(more[0], 'timeOffAhead')?.days.map((d) => d.date)).toEqual(['2026-12-17', '2026-12-19']);
	});
	it('a handled decision does not hide a different gap of the same size in the same week (rules out a fingerprint of action, week and counts only)', () => {
		const today = '2026-12-15';
		const timeOff = (date: string) => input({ today, records: [...doneBefore(today), off(date, date)] });
		const handledOff = decide(timeOff('2026-12-17')).map((d) => d.fingerprint);
		expect(decide({ ...timeOff('2026-12-18'), handled: handledOff })).toHaveLength(1);

		const away = (date: string) => input({ today, calendar: { [date]: 'globo' } });
		const handledAway = decide(away('2026-12-17')).map((d) => d.fingerprint);
		expect(decide({ ...away('2026-12-18'), handled: handledAway })).toHaveLength(1);

		const missed = (date: string) => input({ today: '2026-12-16', records: [...doneBefore('2026-12-16', [date]), off(date, date)] });
		const handledMissed = decide(missed('2026-12-14')).map((d) => d.fingerprint);
		expect(decide({ ...missed('2026-12-15'), handled: handledMissed })).toHaveLength(1);
	});
});

describe('claim 6: changeNote names every affected date and says nothing for the weekly floor', () => {
	const away: Signal = { kind: 'awayUnplanned', dates: ['2026-12-17', '2026-12-18'] };
	const timeOff: Signal = { kind: 'timeOffAhead', days: [{ date: '2026-12-19', reason: 'travel' }] };
	const missed: Signal = { kind: 'missedMainLift', days: [{ date: '2026-12-15', lifts: ['back_squat'] }] };
	const floor: Signal = { kind: 'nextWeekUnwritten', week: 4 };
	it('names every date of every signal (rules out naming only the first date or the first signal)', () => {
		const note = changeNote([away, timeOff, missed]);
		for (const date of ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-15']) expect(note).toContain(date);
	});
	it('the weekly-floor signal adds no text', () => {
		expect(changeNote([floor])).toBe('');
		expect(changeNote([floor, timeOff])).toBe(changeNote([timeOff]));
	});
	it('a rewrite-days decision carries a note naming its dates', () => {
		const [d] = decide(input({ today: '2026-12-16', records: [...doneBefore('2026-12-16'), off('2026-12-18', '2026-12-18')] }));
		expect(d?.action === 'rewrite-days' && d.note).toContain('2026-12-18');
	});
});

describe('claim 7: outside weeks 1 to 13 nothing is decided', () => {
	it('weekOf counts Monday-based weeks from the block start', () => {
		expect([weekOf(blockStart, '2026-11-30'), weekOf(blockStart, '2026-12-06'), weekOf(blockStart, '2026-12-07'), weekOf(blockStart, '2027-02-28')]).toEqual([1, 1, 2, 13]);
		expect(weekOf(blockStart, '2026-11-29')).toBeLessThan(1);
		expect(weekOf(blockStart, '2027-03-01')).toBe(14);
	});
	it('before week 1, even the Friday before with nothing written and time off ahead, nothing is decided', () => {
		const plan = planSessions([week('plan-week-03.json')]);
		for (const today of ['2026-11-27', '2026-11-29']) {
			expect(decide(input({ today, plan, coachWeeks: [], records: [off('2026-11-30', '2026-12-20')], calendar: { '2026-11-30': 'globo' } })), today).toEqual([]);
		}
	});
	it('week 1 is inside the block: Friday of week 1 with week 2 unwritten decides rewrite-week 2, and time off ahead in week 1 decides rewrite-days (rules out a guard that drops week 1)', () => {
		const plan = planSessions([week('plan-week-01.json')]);
		const pastSaved = plan.filter((s) => s.date < '2026-12-04').map((s) => saved(s.date));
		expect(decide(input({ today: '2026-12-04', plan, coachWeeks: [], records: pastSaved }))).toEqual([expect.objectContaining({ action: 'rewrite-week', week: 2 })]);
		const out = decide(input({ today: '2026-11-30', plan, coachWeeks: [], records: [off('2026-12-02', '2026-12-02')] }));
		// why: week 1 has no Monday session, so the first open day is Tuesday 12-01
		expect(out).toEqual([expect.objectContaining({ action: 'rewrite-days', week: 1, from: '2026-12-01' })]);
	});
	it('week 13 is inside the block: time off ahead in week 13 decides rewrite-days for week 13 (rules out a guard that drops week 13)', () => {
		const plan = planSessions([week('plan-week-13.json')]);
		const out = decide(input({ today: '2027-02-22', plan, records: [off('2027-02-25', '2027-02-25')] }));
		expect(out).toEqual([expect.objectContaining({ action: 'rewrite-days', week: 13, from: '2027-02-22' })]);
	});
	it('after week 13, nothing is decided even with stale gaps (rules out a floor for week 14 or later)', () => {
		for (const today of ['2027-03-01', '2027-03-05', '2027-06-04']) expect(decide(input({ today, coachWeeks: [], records: [] })), today).toEqual([]);
	});
});
