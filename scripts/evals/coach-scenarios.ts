import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { withAway, type AwayRecord } from '#lib/domain/away.ts';
import { addDays } from '#lib/domain/calendar.ts';
import { decide, fingerprint, type DecideInput } from '#lib/domain/coach-decide.ts';
import type { DecisionRecord } from '#lib/domain/coach-updates.ts';
import type { LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { planSessions } from '#lib/domain/schedule.ts';
import { liftsToKeep } from '../coach-tick.ts';
import { blockStart, weekDays } from '../head-coach.ts';
import { liftsAhead, plannedTests, weekMonday, type CoachRequest } from '../head-coach/context.ts';
import { aheadSections, testsOf, type OutlineInput } from '../head-coach/outline.ts';
import { weekFileName } from '../plan-generate.ts';
import type { ScenarioExpect } from './coach-checks.ts';

export const fixtureDir = 'scripts/fixtures/coach-tick';

export interface Scenario {
	id: string;
	heldOut: boolean;
	calendar: LocationCalendar;
	request: CoachRequest;
	expect: ScenarioExpect;
	original: PlanSession[];
}

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));
const week = (file: string) => PlanWeek.parse(readJson(file));

// why: the live week is the head coach's when it wrote one, else the committee's, as the app serves it
export function liveWeek(n: number): PlanSession[] {
	const file = [path.join('head-coach/weeks', weekFileName(n)), path.join('plan', weekFileName(n))].find((f) => existsSync(f));
	return file ? week(file) : [];
}

const priorOf = (n: number, override: Record<number, PlanSession[]> = {}) =>
	[n - 3, n - 2, n - 1].filter((w) => w >= 1).map((w) => override[w] ?? liveWeek(w)).filter((w) => w.length > 0);

const records = () => readJson(path.join(fixtureDir, 'records-2026-12-15.json')) as AnyRecord[];
const realCalendar = () => readJson(path.join(fixtureDir, 'locations.json')) as LocationCalendar;

const planWeek = (n: number) => {
	const file = path.join('plan', weekFileName(n));
	return existsSync(file) ? week(file) : [];
};

const testIds = (tests: ReturnType<typeof plannedTests>) => [...new Set(tests.flatMap((t) => t.ids))];

// why: a new week is handed the block plan's tests, exactly as coach-tick hands them, so the eval grades the request production makes
function writeScenario(id: string, n: number, heldOut: boolean, calendar: LocationCalendar = {}, retestWeek = false): Scenario {
	const monday = weekMonday(blockStart, n);
	const tests = plannedTests(planWeek(n));
	return {
		id,
		heldOut,
		calendar,
		request: { mode: 'write', week: n, monday, days: weekDays(monday, calendar), prior: priorOf(n), tests },
		expect: { job: 'rewrite-week', week: n, monday, ...(tests.length ? { tests: testIds(tests) } : {}), ...(retestWeek ? { retestWeek } : {}) },
		original: liveWeek(n)
	};
}

// why: the week before the athlete's own trip of January 2027, with the outline the coach made of it: the trip takes the squat and press training-max checks of week 7, and the outline gives them to week 6
function beforeTripScenario(id: string, n: number, trainingMaxChecks: string[]): Scenario {
	const { stay, decision } = readJson(path.join(fixtureDir, 'trip-week-07.json')) as { stay: AwayRecord; decision: DecisionRecord };
	const calendar = withAway({}, [stay]);
	const monday = weekMonday(blockStart, n);
	const input: OutlineInput = { today: addDays(monday, -3), blockStart, block: planWeek, written: new Map(Array.from({ length: n - 1 }, (_, i) => [i + 1, liveWeek(i + 1)])), calendar, records: [stay], decisions: [decision] };
	const base = writeScenario(id, n, false, calendar);
	const tests = testsOf(input, n, monday);
	return { ...base, request: { ...base.request, mode: 'write', tests, ahead: aheadSections(input, n) }, expect: { ...base.expect, trainingMaxChecks } };
}

// why: a revision scenario is whatever decide() would send on that day, so the eval grades the request production really makes
function reviseScenario(id: string, today: string, current: PlanSession[], heldOut: boolean, input: { records: AnyRecord[]; calendar: LocationCalendar; handled?: string[] }): Scenario {
	const n = current[0]?.week ?? 0;
	const others = [1, 2, 3, 4, 5].filter((w) => w !== n).map(liveWeek);
	const plan = planSessions([...others, current].filter((w) => w.length > 0));
	const decideInput: DecideInput = { today, blockStart, plan, coachWeeks: [], records: input.records, calendar: input.calendar, handled: input.handled ?? [] };
	const decision = decide(decideInput).find((d) => d.action === 'rewrite-days');
	if (!decision || decision.action !== 'rewrite-days') throw new Error(`${id}: decide() returned no rewrite-days on ${today}`);
	const monday = weekMonday(blockStart, n);
	const offDates = decision.signals.flatMap((s) => (s.kind === 'timeOffAhead' ? s.days.map((d) => d.date) : []));
	const tests = plannedTests(current, decision.from);
	const missedLifts = liftsToKeep(decision, monday);
	return {
		id,
		heldOut,
		calendar: input.calendar,
		request: { mode: 'revise', from: decision.from, week: n, monday, days: weekDays(monday, input.calendar), prior: priorOf(n), current, tests, keepLifts: liftsAhead(current, decision.from, missedLifts), note: decision.note },
		expect: { job: 'rewrite-days', week: n, monday, from: decision.from, ...(offDates.length ? { offDates } : {}), ...(missedLifts.length ? { missedLifts } : {}), ...(tests.length ? { tests: testIds(tests) } : {}) },
		original: current
	};
}

// why: a scenario sees only what was recorded by the end of its day (Denver, UTC-7), plus any time off it is about, so later logs never leak into it
const knownBy = (all: AnyRecord[], today: string, inject: string[] = []) =>
	all.filter((r) => Date.parse(r.loggedAt) < Date.parse(`${today}T00:00:00Z`) + 31 * 3_600_000 || ('kind' in r && r.kind === 'timeOff' && inject.includes(r.from)));

// why: a day off is asked about once, at the next run, so by the day of a later scenario production's log already holds the answer about it; without these the scenario would also ask about a day off it is not about
const answeredDeadlift = fingerprint('rewrite-days', 1, [{ kind: 'missedMainLift', days: [{ date: '2026-12-04', lifts: ['deadlift'], reason: 'unavailable' }] }]);
const answeredPress = fingerprint('rewrite-days', 2, [{ kind: 'timeOffAhead', days: [{ date: '2026-12-10', reason: 'other_activity' }] }]);

// why: invented. A blank Monday raises nothing since 2026-12-20, so the squat of week 3 is missed only if the athlete marked the day off
const mondayOff = { kind: 'timeOff', id: '01a2a000-0000-7000-8000-000000000314', from: '2026-12-14', to: '2026-12-14', reason: 'unavailable', loggedAt: '2026-12-15T01:00:00.000Z', deviceId: 'fixture', revision: 1 } as AnyRecord;

export function scenarios(): Scenario[] {
	const all = records();
	const calendar = realCalendar();
	const on = (today: string, inject: string[] = []) => ({ records: knownBy(all, today, inject), calendar });
	const travel: LocationCalendar = { '2026-12-22': 'outdoor', '2026-12-23': 'globo', '2026-12-24': ['hotel', 'outdoor'] };
	return [
		writeScenario('write-w04-home', 4, false),
		writeScenario('write-w05-home', 5, false),
		writeScenario('write-w04-travel', 4, false, travel),
		beforeTripScenario('write-w06-before-trip', 6, ['back_squat', 'shoulder_press']),
		writeScenario('write-w07-home', 7, true),
		writeScenario('write-w12-retest', 12, true, {}, true),
		reviseScenario('revise-w02-travel', '2026-12-08', week(path.join(fixtureDir, 'plan-week-02.json')), false, { ...on('2026-12-08'), handled: [answeredDeadlift] }),
		reviseScenario('revise-w02-time-off', '2026-12-09', week(path.join(fixtureDir, 'coach-week-02.json')), false, { ...on('2026-12-09', ['2026-12-10']), handled: [answeredDeadlift] }),
		reviseScenario('revise-w03-missed-squat', '2026-12-15', liveWeek(3), false, { calendar, records: [...knownBy(all, '2026-12-13'), mondayOff], handled: [answeredDeadlift, answeredPress] }),
		reviseScenario('revise-w01-unavailable', '2026-12-02', week(path.join(fixtureDir, 'plan-week-01.json')), true, on('2026-12-02', ['2026-12-03', '2026-12-04']))
	];
}

