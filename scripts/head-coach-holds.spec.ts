import { globSync, readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocationCalendar } from '#lib/domain/locations.ts';
import { holdProblems, PlanWeek, type PlanSession, type Prescription } from '#lib/domain/plan.ts';
import { withTimedHolds } from './fixtures/timed-holds.ts';
import { coach, validationProblems, weekDays } from './head-coach.ts';
import { outputSchema, weekMonday } from './head-coach/context.ts';

// why: no model calls; the gateway answers from a queue, so coach() runs its real validate-and-retry loop offline
const gateway = vi.hoisted(() => ({ answers: [] as unknown[], messages: [] as string[] }));
vi.mock('./head-coach/gateway.ts', () => ({
	viaGateway: () => true,
	runGateway: async (message: string) => {
		gateway.messages.push(message);
		return { output: { sessions: gateway.answers.shift() }, costUsd: 0, seconds: 0, generationId: undefined };
	}
}));

const readWeek = (file: string): PlanSession[] => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
// why: the coach's real week 2 and calendar; it wrote its plank and L-sit as reps, the fault the athlete met
const written = readWeek('scripts/fixtures/coach-tick/coach-week-02.json');
const timed = withTimedHolds(written);
const calendar = LocationCalendar.parse(JSON.parse(readFileSync('scripts/fixtures/coach-tick/locations.json', 'utf8')));
const planWeeks = globSync('plan/week-*.json').sort();
const coachWeeks = globSync('head-coach/weeks/week-*.json').sort();

const thursday = timed.find((s) => s.date === '2026-12-10')!;
const withWork = (...prescriptions: Prescription[]): PlanSession => ({
	...thursday,
	blocks: [{ name: 'Skill', kind: 'skill', minutes: 6, hard: false, restSeconds: 60, prescriptions }]
});

describe('claim 2: validation refuses a hold written as reps', () => {
	it('the real week fails on exactly its two holds, each named by date and block; with both as holdSets it passes (rules out catching only the L-sit, or a message the model cannot act on)', () => {
		const problems = validationProblems(written, calendar);
		expect(problems).toHaveLength(2);
		expect(problems[0]).toContain('2026-12-08 Trunk');
		expect(problems[1]).toContain('2026-12-10 L-sit');
		for (const problem of problems) expect(problem).toContain('holdSets');
		expect(validationProblems(timed, calendar)).toEqual([]);
	});

	const refused: [string, Prescription][] = [
		['L-sit 4 x 1 with "15-second hold", as the live week 4 had it', { kind: 'fixedSets', movement: 'l_sit', sets: 4, reps: 1, caption: '15-second hold' }],
		['L-sit 4 x 1 with no caption', { kind: 'fixedSets', movement: 'l_sit', sets: 4, reps: 1 }],
		['plank with its seconds written as reps', { kind: 'fixedSets', movement: 'plank', sets: 3, reps: 60 }],
		['a max-rep plank', { kind: 'maxReps', movement: 'plank' }],
		['a set named a hold', { kind: 'fixedSets', movement: 'hspu', name: 'Handstand hold', sets: 4, reps: 1 }],
		['a set named a hold, its seconds written as reps', { kind: 'fixedSets', movement: 'sit_up', name: 'Hollow hold', sets: 3, reps: 30 }],
		['an unloaded dead hang', { kind: 'fixedSets', movement: 'pull_up', name: 'Dead hang', sets: 3, reps: 1 }],
		['an unloaded wall sit', { kind: 'fixedSets', movement: 'air_squat', name: 'Wall sit', sets: 3, reps: 45 }],
		['30 reps of a "30 s hold"', { kind: 'fixedSets', movement: 'sit_up', sets: 3, reps: 30, caption: '30 s hold' }],
		['a set captioned a hold', { kind: 'fixedSets', movement: 'hspu', sets: 4, reps: 1, caption: '20 s wall hold' }],
		['L-sit reps in an AMRAP', { kind: 'amrap', minutes: 10, movements: [{ movement: 'push_up', reps: 10 }, { movement: 'l_sit', reps: 1 }] }],
		['plank reps in an EMOM', { kind: 'emom', minutes: 10, movements: [{ movement: 'plank', reps: 1 }] }],
		['plank reps for time', { kind: 'forTime', rounds: 3, movements: [{ movement: 'plank', reps: 30 }] }],
		['L-sit reps in intervals', { kind: 'intervals', rounds: 5, restSeconds: 45, movements: [{ movement: 'l_sit', reps: 1 }] }]
	];
	it.each(refused)('%s is one problem, reported by validationProblems (rules out a check that knows only one way to write it)', (_, prescription) => {
		const session = withWork(prescription);
		expect(holdProblems(session)).toHaveLength(1);
		expect(validationProblems([session], calendar)).toEqual(expect.arrayContaining(holdProblems(session)));
	});

	const allowed: [string, Prescription][] = [
		['a clean and jerk single', { kind: 'fixedSets', movement: 'clean_and_jerk', sets: 1, reps: 1, enterLoad: true, caption: 'Last sound single' }],
		['a CrossFit Total attempt', { kind: 'fixedSets', movement: 'deadlift', sets: 1, reps: 1, enterLoad: true, caption: 'Attempt 3' }],
		['five sets of 5 pull-ups', { kind: 'fixedSets', movement: 'pull_up', sets: 5, reps: 5 }],
		['a loaded single with a pause', { kind: 'fixedSets', movement: 'back_squat', sets: 3, reps: 1, load: 225, caption: '2 s hold in the bottom' }],
		['a single cued "Hold the brace"', { kind: 'fixedSets', movement: 'deadlift', sets: 1, reps: 1, load: 315, caption: 'Hold the brace' }],
		['paused front squats named with their pause', { kind: 'fixedSets', movement: 'front_squat', name: 'Front squat, 2 s hold', sets: 3, reps: 5, load: 135 }],
		['sets of 5 with a pause in each rep', { kind: 'fixedSets', movement: 'pull_up', sets: 3, reps: 5, caption: '2 s hold at the top' }],
		['seconds of L-sit in intervals', { kind: 'intervals', rounds: 5, restSeconds: 45, movements: [{ movement: 'l_sit', seconds: 15 }] }],
		['seconds of plank in an EMOM', { kind: 'emom', minutes: 10, movements: [{ movement: 'plank', seconds: 30 }] }],
		['holdSets', { kind: 'holdSets', movement: 'l_sit', sets: 4, seconds: 15, secondsTo: 20, caption: 'dip bars' }]
	];
	it.each(allowed)('%s is not a problem (rules out refusing every single, or every held movement)', (_, prescription) => {
		expect(holdProblems(withWork(prescription))).toEqual([]);
	});
});

describe('claim 2, satisfiable: a week with holds always has an answer validation accepts', () => {
	it.each(planWeeks)('%s, as the committee wrote it, has no hold problem (rules out refusing real singles, or the max L-sit test the coach is told to keep)', (file) => {
		expect(readWeek(file).flatMap(holdProblems)).toEqual([]);
	});

	it('the schema the model must answer in accepts the week with holdSets and refuses one with no seconds (rules out asking for a kind the emitted schema does not have)', () => {
		const schema = outputSchema(JSON.parse(readFileSync('schemas/plan-week.json', 'utf8')) as Record<string, unknown>);
		const accepts = new Ajv2020({ allErrors: true, validateFormats: false, strict: false }).compile(schema);
		const answer = { sessions: timed.map(({ id: _, signedBy: __, ...s }) => s) };
		expect(JSON.stringify(answer)).toContain('"holdSets"');
		expect(accepts(answer), JSON.stringify(accepts.errors)).toBe(true);
		expect(accepts(JSON.parse(JSON.stringify(answer).replaceAll('"seconds":15', '"reps":15')))).toBe(false);
	});
});

describe('claim 2: the coach is asked again', () => {
	beforeEach(() => {
		gateway.answers = [];
		gateway.messages = [];
	});
	const docs = { athlete: 'athlete', current: 'current', profiles: {} };
	const monday = weekMonday('2026-11-30', 2);
	const request = { mode: 'write' as const, week: 2, monday, days: weekDays(monday, calendar), prior: [], tests: [] };

	it('the real week, then the same week with holdSets: accepted on attempt 2, and the retry names both blocks and holdSets (rules out a check never wired into the retry)', async () => {
		gateway.answers = [written, timed];
		const run = await coach(request, docs, calendar, 'test/model');
		expect(run.attempts).toBe(2);
		expect(run.sessions.flatMap(holdProblems)).toEqual([]);
		const retry = gateway.messages[1]!.slice(gateway.messages[0]!.length);
		for (const text of ['2026-12-08 Trunk', '2026-12-10 L-sit', 'holdSets']) expect(retry).toContain(text);
	});

	it('holds written as reps twice are never published (rules out letting the last attempt through)', async () => {
		gateway.answers = [written, written, timed];
		await expect(coach(request, docs, calendar, 'test/model')).rejects.toThrow('failed validation');
		expect(gateway.messages).toHaveLength(2);
	});
});

describe('claim 2: the live coach weeks are converted', () => {
	it('the coach has live weeks (base: rules out the claim below passing on nothing)', () => {
		expect(coachWeeks).not.toEqual([]);
	});

	it.each(coachWeeks)('%s writes no hold as reps (rules out a live week left as the athlete met it on 2026-12-24)', (file) => {
		expect(readWeek(file).flatMap(holdProblems)).toEqual([]);
	});
});
