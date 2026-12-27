import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { AwayRecord, withAway } from '#lib/domain/away.ts';
import { decide } from '#lib/domain/coach-decide.ts';
import type { DecisionRecord } from '#lib/domain/coach-updates.ts';
import { PlanWeek, type PlanSession, type Prescription } from '#lib/domain/plan.ts';
import { act, readLivePlan } from '../coach-tick.ts';
import { hashOf } from '../coach/signatures.ts';
import { judge } from '../fixtures/coach-stand-in.ts';
import { frozenRepo } from '../fixtures/frozen-repo.ts';
import { blockStart, readDocs } from '../head-coach.ts';
import { buildMessage } from '../head-coach/context.ts';
import type { CheckResult } from './coach-checks.ts';
import { grade } from './coach-eval.ts';
import { scenarios, type Scenario } from './coach-scenarios.ts';

// why: no model is called; the stand-in only keeps the message the tick sends
vi.mock('../head-coach/gateway.ts', async () => (await import('../fixtures/coach-stand-in.ts')).gateway);

const tripId = 'write-w06-before-trip';
const { stay, decision } = JSON.parse(readFileSync('scripts/fixtures/coach-tick/trip-week-07.json', 'utf8')) as { stay: AwayRecord; decision: DecisionRecord };

const repo = process.cwd();
const frozen = frozenRepo();
const coachWeek = (n: number) => path.join(frozen, `head-coach/weeks/week-0${n}.json`);
for (const n of [4, 5]) cpSync(`e2e/fixtures/plan/week-0${n}.json`, coachWeek(n));
process.chdir(frozen);
afterAll(() => {
	process.chdir(repo);
	rmSync(frozen, { recursive: true, force: true });
});

const all = scenarios();
const find = (id: string, from = all): Scenario => {
	const found = from.find((s) => s.id === id);
	if (!found) throw new Error(`no scenario ${id}`);
	return found;
};
const trip = find(tripId);
const planWeek = (n: number): PlanSession[] => PlanWeek.parse(JSON.parse(readFileSync(`plan/week-0${n}.json`, 'utf8')));

type PercentSets = Extract<Prescription, { kind: 'percentSets' }>;
const isLift = (lift: string) => (p: Prescription): p is PercentSets => p.kind === 'percentSets' && p.lift === lift;
const setsOf = (sessions: PlanSession[], lift: string): PercentSets[] => sessions.flatMap((s) => s.blocks.flatMap((b) => b.prescriptions.filter(isLift(lift))));
const without = (sessions: PlanSession[], lift: string): PlanSession[] =>
	sessions.map((s) => ({ ...s, blocks: s.blocks.map((b) => ({ ...b, prescriptions: b.prescriptions.filter((p) => !isLift(lift)(p)) })).filter((b) => b.prescriptions.length > 0) }));
// why: the block plan's own check of week 7, 70/80/90/100%, in place of week 6's 75/85/95%
const checking = (...lifts: string[]) => {
	const week = planWeek(6);
	for (const lift of lifts) setsOf(week, lift)[0]!.sets = setsOf(planWeek(7), lift)[0]!.sets;
	return week;
};
const prepared = () => without(checking('back_squat', 'shoulder_press'), 'deadlift');

const result = (checks: CheckResult[], id: string): CheckResult => {
	const found = checks.find((c) => c.id === id);
	if (!found) throw new Error(`check ${id} did not run`);
	return found;
};
const prepares = (week: PlanSession[]) => result(grade(trip, week), 'prepares-for-trip');
const once = (week: PlanSession[], scenario = trip) => result(grade(scenario, week), 'main-lifts-once');

describe('claim 0: trip-week-07.json is the outline the coach logged and the stay it was made for', () => {
	// why: the hash of the entry in head-coach/decisions.jsonl at 97151e2; the log itself is live data, which CI's busy-calendar job replaces
	it('its decision is still the entry the coach logged, word for word (rules out an intent reworded to suit the check)', () => {
		expect(hashOf(JSON.stringify(decision))).toBe('0b7f521226c1f0d9');
	});

	it('its stay is a record the app accepts, and covers exactly the days the outline names as its cause (rules out a stay a day short, a day long or elsewhere)', () => {
		expect(AwayRecord.parse(stay)).toEqual(stay);
		const days = Object.entries(withAway({}, [stay])).map(([date, place]) => `${date}@${String(place)}`);
		expect(decision.outline!.causes).toEqual([{ week: 7, cause: days.join('+') }]);
	});
});

describe('claim 1: write-w06-before-trip is the request production would send', () => {
	it('its message is the one the tick sends on Friday 2027-01-01 with that stay and that log, the athlete record aside (rules out a hand-built outline, coming weeks or tests that drift from the tick)', async () => {
		const today = '2027-01-01';
		const calendar = withAway({}, [stay]);
		writeFileSync(path.join(frozen, 'head-coach/locations.json'), JSON.stringify(calendar));
		const { plan, coachWeeks } = readLivePlan();
		const due = decide({ today, blockStart, plan, coachWeeks, records: [stay], calendar, handled: [] }).find((d) => d.action === 'rewrite-week');
		expect(due?.week).toBe(6);
		judge.sent = [];
		await act(due!, today, 'test/judge', undefined, { plan, records: [stay], decisions: [decision], restore: true });
		const sent = judge.sent[0]!.message.replace(/<athlete_record>[\s\S]*?<\/athlete_record>\n\n/, '');
		expect(buildMessage(trip.request, readDocs('.'))).toBe(sent);
	});

	it('the outline stands in it, every intent as logged, beside week 7 on running paths from Monday to Thursday only (rules out an outline that lapsed because the stay is missing or differs)', () => {
		const ahead = trip.request.ahead ?? '';
		expect(decision.outline!.weeks.map((w) => w.week)).toEqual([6, 7, 8]);
		for (const { week, intent } of decision.outline!.weeks) expect(ahead).toContain(`Week ${week}: ${intent}`);
		expect([...ahead.matchAll(/^(\S+) \w+ \| outdoor \|/gm)].map((m) => m[1])).toEqual(['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14']);
	});

	it('weeks 6 to 8 written later by the coach leave its request and what it expects as they were (rules out reading head-coach/ for the week itself or the weeks after it)', () => {
		try {
			for (const n of [6, 7, 8]) writeFileSync(coachWeek(n), JSON.stringify(planWeek(n).map((s) => ({ ...s, title: 'Written later' }))));
			const later = find(tripId, scenarios());
			expect(later.original[0]!.title, 'the later weeks are really there to be read').toBe('Written later');
			expect({ request: later.request, expect: later.expect }).toEqual({ request: trip.request, expect: trip.expect });
		} finally {
			for (const n of [6, 7, 8]) rmSync(coachWeek(n), { force: true });
		}
	});
});

describe('claim 2: prepares-for-trip wants a set at the whole training max for the squat and the press', () => {
	it('week 6 with the squat and press checks of week 7 passes, also at 105% or with lighter sets after the check (rules out exactly 100%, or reading only the last set)', () => {
		expect(prepares(prepared())).toMatchObject({ pass: true, tier: 'property' });
		const heavier = prepared();
		setsOf(heavier, 'back_squat')[0]!.sets.at(-1)!.pct = 1.05;
		setsOf(heavier, 'shoulder_press')[0]!.sets.push({ pct: 0.75, reps: 5, amrap: false });
		expect(prepares(heavier).pass).toBe(true);
	});

	it('the ordinary week 6, up to 95%, fails and names both lifts, even when its text calls the sets a training max check at 100% (rules out a lower bar, or trusting the words)', () => {
		const named = planWeek(6).map((s) => ({ ...s, title: 'Training max check', why: 'Check the squat and press training max at 100%.', blocks: s.blocks.map((b) => ({ ...b, name: 'Training max check', notes: 'Training max check at 100%.' })) }));
		for (const week of [planWeek(6), named]) {
			expect(Math.max(...setsOf(week, 'back_squat').flatMap((p) => p.sets.map((s) => s.pct)))).toBe(0.95);
			const check = prepares(week);
			expect(check.pass).toBe(false);
			expect(check.detail).toMatch(/back_squat.*shoulder_press/);
		}
	});

	it.each([
		['back_squat', 'shoulder_press'],
		['shoulder_press', 'back_squat']
	])('checking %s and the deadlift but not %s fails and names only the one left out (rules out any one check, or any two, being enough)', (checked, left) => {
		const check = prepares(checking(checked, 'deadlift'));
		expect(check.pass).toBe(false);
		expect(check.detail).toContain(left);
		expect(check.detail).not.toContain(checked);
	});

	it('no other scenario names such lifts or runs it (rules out a check that marks ordinary weeks down)', () => {
		expect(trip.expect.trainingMaxChecks).toEqual(['back_squat', 'shoulder_press']);
		for (const s of all.filter((x) => x.id !== tripId)) {
			expect(s.expect.trainingMaxChecks, s.id).toBeUndefined();
			expect(grade(s, s.original).map((c) => c.id), s.id).not.toContain('prepares-for-trip');
		}
	});
});

describe('claim 3: main-lifts-once lets the outline rest the deadlift, and nothing more', () => {
	it('a week with no deadlift passes before the trip and fails in every other ordinary week (rules out dropping the deadlift from the check everywhere)', () => {
		expect(setsOf(prepared(), 'deadlift')).toEqual([]);
		expect(once(prepared()).pass).toBe(true);
		for (const id of ['write-w04-home', 'write-w04-travel', 'write-w05-home', 'write-w07-home']) {
			const s = find(id);
			expect(once(planWeek(s.expect.week), s).pass, id).toBe(true);
			expect(once(without(planWeek(s.expect.week), 'deadlift'), s).pass, id).toBe(false);
		}
	});

	it.each(['back_squat', 'shoulder_press'])('a week with no %s fails (rules out skipping the check for the whole scenario)', (lift) => {
		expect(once(without(prepared(), lift)).pass).toBe(false);
	});

	it.each(['back_squat', 'shoulder_press', 'deadlift'])('%s on two days fails, and on one passes (rules out counting only the lifts being checked)', (lift) => {
		const week = checking('back_squat', 'shoulder_press');
		expect(once(week).pass).toBe(true);
		const block = structuredClone(week.flatMap((s) => s.blocks).find((b) => b.prescriptions.some(isLift(lift)))!);
		week.at(-1)!.blocks.push(block);
		expect(once(week).pass).toBe(false);
	});
});
