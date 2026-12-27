import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { withAway, type AwayRecord } from '#lib/domain/away.ts';
import { addDays } from '#lib/domain/calendar.ts';
import { decide, type Decision } from '#lib/domain/coach-decide.ts';
import { LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type Location, type PlanSession } from '#lib/domain/plan.ts';
import { decideCalendar } from './coach-tick.ts';
import { syncCalendar } from './locations-pull.ts';

// why: the frozen block plan, as the coach would leave it: row-5k at the rec center on Fri 2027-01-22 (week 8), most-improved-wod-3-cardio there on Mon 2027-02-01 (week 10). Every trip is invented
const blockStart = '2026-11-30';
const weekNumbers = Array.from({ length: 13 }, (_, i) => i + 1);
const block = new Map(weekNumbers.map((n) => [n, PlanWeek.parse(JSON.parse(readFileSync(`e2e/fixtures/plan/week-${String(n).padStart(2, '0')}.json`, 'utf8')))]));
const blockWeek = (n: number) => block.get(n) ?? [];
const planned = [...block.values()].flat();

const movedTo = (places: Record<string, Location>): PlanSession[] => planned.map((s) => ({ ...s, location: places[s.date] ?? s.location }));
const saved = (date: string, i: number) => ({ kind: 'session', sessionDate: date, id: `01a2a000-0000-7000-8000-${String(i).padStart(12, '0')}`, loggedAt: '2026-12-01T00:00:00.000Z', deviceId: 'fixture', revision: 1 }) as AnyRecord;

let serial = 0;
const stay = (from: string, to: string, place: Location, loggedOn: string, removedOn?: string): AwayRecord => ({
	kind: 'away',
	from,
	to,
	place,
	id: `01a2a000-0000-7000-9000-${String(++serial).padStart(12, '0')}`,
	loggedAt: `${loggedOn}T08:00:00.000Z`,
	deviceId: 'fixture',
	revision: removedOn ? 2 : 1,
	...(removedOn ? { deletedAt: `${removedOn}T09:00:00.000Z` } : {})
});

const nights = (from: string, to: string, plan: PlanSession[], stays: readonly AwayRecord[] = [], calendar: LocationCalendar = withAway({}, stays)): Decision[] => {
	const asked: Decision[] = [];
	for (let today = from; today <= to; today = addDays(today, 1)) {
		const records = [...stays, ...plan.filter((s) => s.date < today).map((s, i) => saved(s.date, i))];
		asked.push(...decide({ today, blockStart, plan, coachWeeks: weekNumbers, records, calendar: decideCalendar(calendar, plan, blockWeek, records), handled: [] }));
	}
	return asked;
};
const moved = (asked: Decision[]) => [...new Set(asked.flatMap((d) => d.signals.flatMap((s) => (s.kind === 'awayUnplanned' ? s.dates.map((date, i) => `${date} ${s.places?.[i]}`) : []))))];

describe("a session at the place its week's test needs is left there; any other session away from where the athlete will be is not", () => {
	it('the block plan as written, with nothing set on the calendar, raises nothing on any night of the block (rules out calling the row and the week 10 test home)', () => {
		expect(planned.filter((s) => s.location === 'rec').map((s) => s.date)).toEqual(['2027-01-22', '2027-02-01']);
		expect(nights('2026-11-30', '2027-02-27', planned)).toEqual([]);
	});

	it("the row moved to the rec center on Wednesday 01-20 raises nothing (rules out allowing only the test's planned day)", () => {
		expect(nights('2027-01-18', '2027-01-23', movedTo({ '2027-01-20': 'rec', '2027-01-22': 'home' }))).toEqual([]);
	});

	it('in weeks 8 and 10 a session still at a hotel on a day that is home again is raised, and only it (rules out letting every place pass in a week with such a test)', () => {
		expect(moved(nights('2027-01-18', '2027-01-20', movedTo({ '2027-01-20': 'hotel' })))).toEqual(['2027-01-20 home']);
		expect(moved(nights('2027-02-01', '2027-02-05', movedTo({ '2027-02-05': 'hotel' })))).toEqual(['2027-02-05 home']);
	});

	it('a rec-center session in week 9, which tests nothing there, is raised (rules out letting the rec center pass in every week)', () => {
		expect(moved(nights('2027-01-25', '2027-01-29', movedTo({ '2027-01-29': 'rec' })))).toEqual(['2027-01-29 home']);
	});
});

describe('a place the athlete set stands on the day of a rec-center test, home included, and counts only while the app counts it', () => {
	const testDays = [
		['the row', '2027-01-22', '2027-01-17'],
		['the week 10 test', '2027-02-01', '2027-01-31']
	] as const;
	const before = '2027-01-10';
	const later = '2027-01-11';

	it.each(testDays.flatMap(([test, date, from]) => (['home', 'outdoor', 'hotel'] as const).map((place) => [test, place, date, from] as const)))('%s, that day set to %s in the app: raised with that place every night from the Sunday before (rules out reading only the calendar, which cannot say home was set, or keeping the rec center over what the athlete set)', (_test, place, date, from) => {
		const set = [stay(date, date, place, before)];
		expect(withAway({}, set)).toEqual(place === 'home' ? {} : { [date]: place });
		for (let night: string = from; night <= date; night = addDays(night, 1)) expect(moved(nights(night, night, planned, set)), night).toEqual([`${date} ${place}`]);
	});

	const cases: [string, (date: string) => AwayRecord[], Location | undefined][] = [
		['home, then removed', (d) => [stay(d, d, 'home', before, later)], undefined],
		['a hotel stay, then removed', (d) => [stay(addDays(d, -2), addDays(d, 1), 'hotel', before, later)], undefined],
		['home the day before only', (d) => [stay(addDays(d, -1), addDays(d, -1), 'home', before)], undefined],
		['home for a stretch around it', (d) => [stay(addDays(d, -2), addDays(d, 1), 'home', before)], 'home'],
		['a hotel stay, then that day changed to home', (d) => [stay(d, addDays(d, 1), 'home', later), stay(d, addDays(d, 1), 'hotel', before)], 'home'],
		['home, then changed to a hotel', (d) => [stay(d, d, 'hotel', later), stay(d, d, 'home', before)], 'hotel'],
		['a hotel stay, then home, then the home removed', (d) => [stay(d, d, 'hotel', before), stay(d, d, 'home', later, later)], 'hotel'],
		['home twice, one of them removed', (d) => [stay(d, d, 'home', before), stay(d, d, 'home', later, later)], 'home']
	];
	it.each(testDays.flatMap(([test, date, from]) => cases.map(([what, stays, place]) => ({ test, what, stays, place, date, from }))))('$test, with $what: the place that stands is $place (rules out counting a removed stay, the first one logged, or a stay on another day)', ({ stays, place, date, from }) => {
		const raised = moved(nights(from, date, planned, stays(date))).filter((m) => m.startsWith(date));
		expect(raised).toEqual(place ? [`${date} ${place}`] : []);
	});

	it("a hotel stay over week 8 the nightly pull already wrote to the coach's calendar, then removed in the app: the next pull takes it out, and the row at the rec center is left there (rules out a calendar that keeps a stay the athlete removed)", async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'coach-tick-test-places-'));
		try {
			const file = path.join(dir, 'locations.json');
			writeFileSync(file, '{}\n');
			const trip = stay('2027-01-18', '2027-01-23', 'hotel', before);
			const pull = async (stays: AwayRecord[]) => {
				await syncCalendar(file, { SYNC_TOKEN: 'fixture' }, (async () => Response.json({ records: stays })) as typeof fetch);
				return LocationCalendar.parse(JSON.parse(readFileSync(file, 'utf8')));
			};
			const during = await pull([trip]);
			expect(moved(nights('2027-01-17', '2027-01-17', planned, [trip], during))).toContain('2027-01-22 hotel');
			const removed = { ...trip, revision: 2, deletedAt: `${later}T09:00:00.000Z` };
			expect(moved(nights('2027-01-17', '2027-01-17', planned, [removed], await pull([removed])))).toEqual([]);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
