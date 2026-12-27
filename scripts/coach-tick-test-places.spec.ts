import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays } from '#lib/domain/calendar.ts';
import { decide, type Decision } from '#lib/domain/coach-decide.ts';
import type { LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type Location, type PlanSession } from '#lib/domain/plan.ts';
import { decideCalendar } from './coach-tick.ts';

// why: the frozen block plan, as the coach would leave it: row-5k at the rec center on Fri 2027-01-22 (week 8), most-improved-wod-3-cardio there on Mon 2027-02-01 (week 10). Every trip is invented
const blockStart = '2026-11-30';
const weekNumbers = Array.from({ length: 13 }, (_, i) => i + 1);
const block = new Map(weekNumbers.map((n) => [n, PlanWeek.parse(JSON.parse(readFileSync(`e2e/fixtures/plan/week-${String(n).padStart(2, '0')}.json`, 'utf8')))]));
const blockWeek = (n: number) => block.get(n) ?? [];
const planned = [...block.values()].flat();

const movedTo = (places: Record<string, Location>): PlanSession[] => planned.map((s) => ({ ...s, location: places[s.date] ?? s.location }));
const saved = (date: string, i: number) => ({ kind: 'session', sessionDate: date, id: `01a2a000-0000-7000-8000-${String(i).padStart(12, '0')}`, loggedAt: '2026-12-01T00:00:00.000Z', deviceId: 'fixture', revision: 1 }) as AnyRecord;
const nights = (from: string, to: string, plan: PlanSession[], calendar: LocationCalendar): Decision[] => {
	const asked: Decision[] = [];
	for (let today = from; today <= to; today = addDays(today, 1)) {
		const records = plan.filter((s) => s.date < today).map((s, i) => saved(s.date, i));
		asked.push(...decide({ today, blockStart, plan, coachWeeks: weekNumbers, records, calendar: decideCalendar(calendar, plan, blockWeek), handled: [] }));
	}
	return asked;
};
const moved = (asked: Decision[]) => [...new Set(asked.flatMap((d) => d.signals.flatMap((s) => (s.kind === 'awayUnplanned' ? s.dates.map((date, i) => `${date} ${s.places?.[i]}`) : []))))];

describe("a session at the place its week's test needs is left there; any other session away from where the athlete will be is not", () => {
	it('the block plan as written, with nothing set on the calendar, raises nothing on any night of the block (rules out calling the row and the week 10 test home)', () => {
		expect(planned.filter((s) => s.location === 'rec').map((s) => s.date)).toEqual(['2027-01-22', '2027-02-01']);
		expect(nights('2026-11-30', '2027-02-27', planned, {})).toEqual([]);
	});

	it("the row moved to the rec center on Wednesday 01-20 raises nothing (rules out allowing only the test's planned day)", () => {
		expect(nights('2027-01-18', '2027-01-23', movedTo({ '2027-01-20': 'rec', '2027-01-22': 'home' }), {})).toEqual([]);
	});

	it('in weeks 8 and 10 a session still at a hotel on a day that is home again is raised, and only it (rules out letting every place pass in a week with such a test)', () => {
		expect(moved(nights('2027-01-18', '2027-01-20', movedTo({ '2027-01-20': 'hotel' }), {}))).toEqual(['2027-01-20 home']);
		expect(moved(nights('2027-02-01', '2027-02-05', movedTo({ '2027-02-05': 'hotel' }), {}))).toEqual(['2027-02-05 home']);
	});

	it('a rec-center session in week 9, which tests nothing there, is raised (rules out letting the rec center pass in every week)', () => {
		expect(moved(nights('2027-01-25', '2027-01-29', movedTo({ '2027-01-29': 'rec' }), {}))).toEqual(['2027-01-29 home']);
	});

	it.each(['home', 'outdoor', 'hotel'] as const)('the athlete says they will be at %s on the day of the row: it is raised with that place (rules out keeping the rec center over what the athlete set)', (place) => {
		expect(moved(nights('2027-01-18', '2027-01-22', planned, { '2027-01-22': place }))).toEqual([`2027-01-22 ${place}`]);
	});
});
