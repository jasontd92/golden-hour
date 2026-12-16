import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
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
	it('a mismatch next week does not fire this week (rules out scanning the whole plan)', () => {
		expect(decide(input({ today: '2026-12-16', calendar: { '2026-12-22': 'globo' } }))).toEqual([]);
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
	it('time off on past days decides nothing (rules out reacting to every time-off record)', () => {
		const records = [saved('2026-12-14'), off('2026-12-15', '2026-12-15')];
		expect(decide(input({ today: '2026-12-16', records }))).toEqual([]);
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

describe('claim 4: a missed main-lift day, while a planned session remains later in the week', () => {
	it('Tuesday 12-15 (percentSets) not logged, seen on Wednesday, decides rewrite-days for week 3 naming 12-15', () => {
		const out = decide(input({ today: '2026-12-16', records: doneBefore('2026-12-16', ['2026-12-15']) }));
		expect(out).toHaveLength(1);
		expect(out[0]).toMatchObject({ action: 'rewrite-days', week: 3, from: '2026-12-16' });
		expect(signal(out[0], 'missedMainLift')?.days.map((d) => d.date)).toEqual(['2026-12-15']);
		expect(signal(out[0], 'missedMainLift')?.days[0]?.lifts.length).toBeGreaterThan(0);
	});
	it('a missed Monday main lift (12-14), seen Tuesday, counts as this week (rules out a week that starts after Monday)', () => {
		const out = decide(input({ today: '2026-12-15', records: [] }));
		expect(out).toEqual([expect.objectContaining({ action: 'rewrite-days', week: 3, from: '2026-12-15' })]);
		expect(signal(out[0], 'missedMainLift')?.days.map((d) => d.date)).toEqual(['2026-12-14']);
	});
	it('a missed day with no main lift (Wednesday 12-16) decides nothing (rules out reacting to every not-logged day)', () => {
		expect(decide(input({ today: '2026-12-17', records: doneBefore('2026-12-17', ['2026-12-16']) }))).toEqual([]);
	});
	it('a main-lift day with sets but no save is in progress, not missed (rules out "no saved session" alone)', () => {
		const records = [...doneBefore('2026-12-16', ['2026-12-15']), set('2026-12-15')];
		expect(decide(input({ today: '2026-12-16', records }))).toEqual([]);
	});
	it('a main-lift day covered by time off is off, not missed (rules out ignoring time off)', () => {
		const records = [...doneBefore('2026-12-16', ['2026-12-15']), off('2026-12-15', '2026-12-15')];
		expect(decide(input({ today: '2026-12-16', records }))).toEqual([]);
	});
	it('with no planned session left later in the week, a missed main lift decides nothing, even though next week has sessions (rules out looking past the week)', () => {
		const plan = realPlan.filter((s) => s.date !== '2026-12-19');
		const today = '2026-12-19';
		const records = plan.filter((s) => s.date < today && s.date !== '2026-12-18').map((s) => saved(s.date));
		expect(decide(input({ today, plan, records }))).toEqual([]);
	});
	it('when the only day left is time off, the rewrite is for the time off and the missed lift is not in its signals (rules out "an open day remains" standing in for "a planned session remains")', () => {
		const plan = realPlan.filter((s) => s.date !== '2026-12-19');
		const today = '2026-12-18';
		// why: Tue 12-15 (main lift) missed, today 12-18 off and Saturday removed, so nothing is left to train this week
		const records = [...plan.filter((s) => s.date < today && s.date !== '2026-12-15').map((s) => saved(s.date)), off('2026-12-18', '2026-12-18')];
		const out = decide(input({ today, plan, records }));
		expect(out).toHaveLength(1);
		expect(kinds(out[0]!)).toEqual(['timeOffAhead']);
	});
	it('a main lift missed last week is not carried into this week (rules out scanning every past day)', () => {
		const plan = planSessions([week('coach-week-02.json'), week('plan-week-03.json')]);
		const records = plan.filter((s) => s.date < '2026-12-15' && s.date !== '2026-12-11').map((s) => saved(s.date));
		expect(decide(input({ today: '2026-12-15', plan, records }))).toEqual([]);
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

		const missed = (date: string) => input({ today: '2026-12-16', records: doneBefore('2026-12-16', [date]) });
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
