import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Location, Prescription } from '#lib/domain/plan.ts';
import { plannedTestWork } from './fixtures/planned-tests.ts';
import { coach, weekDays } from './head-coach.ts';
import { weekMonday, type CoachRequest } from './head-coach/context.ts';

// why: no model calls; the gateway answers from a queue, so coach() runs its real validate-and-retry loop offline
const gateway = vi.hoisted(() => ({ answers: [] as unknown[], messages: [] as string[] }));
vi.mock('./head-coach/gateway.ts', () => ({
	viaGateway: () => true,
	runGateway: async (message: string) => {
		gateway.messages.push(message);
		if (gateway.answers.length === 0) throw new Error('test script ran out: more model calls than the test allowed');
		return { output: { sessions: gateway.answers.shift() }, costUsd: 0, seconds: 0 };
	}
}));
beforeEach(() => {
	gateway.answers = [];
	gateway.messages = [];
});

const docs = { athlete: 'a', current: 'c', profiles: {} };
const easyRun: Prescription = { kind: 'steady', movement: 'run', minutes: 40 };
const session = (date: string, week: number, location: Location, prescriptions: Prescription[], tests?: string[]) => ({
	date,
	week,
	location,
	title: 'Answer',
	why: 'Keeps the week going.',
	rpe: 6,
	...(tests ? { tests } : {}),
	blocks: [{ name: 'Work', kind: 'metcon', minutes: 20, hard: true, restSeconds: 120, prescriptions }]
});
async function ask(week: number, date: string, location: Location, ...answers: unknown[]) {
	const monday = weekMonday('2026-11-30', week);
	const calendar = { [date]: location };
	gateway.answers = answers.map((a) => [a]);
	gateway.messages = [];
	const run = await coach({ week, monday, days: weekDays(monday, calendar), prior: [], mode: 'write' } as CoachRequest, docs, calendar, 'test/model');
	const problems = gateway.messages[1]?.split('Your last answer failed validation:\n')[1]?.split('\nReturn the corrected week.')[0]?.split('\n') ?? [];
	return { run, problems };
}

const planned = plannedTestWork('plan');

describe('a test id is accepted on the work the block plan gives that test, and refused on an easy run', () => {
	it('the block plan holds 22 tests of 15 kinds (so the cases below are not empty)', () => {
		expect(planned).toHaveLength(22);
		expect(new Set(planned.map((t) => t.id)).size).toBe(15);
	});

	it.each(planned)("$id on $date: the block plan's own work is accepted the first time (rules out a check the honest answer fails)", async ({ id, date, week, location, block }) => {
		const { run } = await ask(week, date, location, session(date, week, location, block.prescriptions, [id]));
		expect(run.attempts).toBe(1);
	});

	it.each(planned)('$id on $date: an easy run with its label is refused, and the retry names the date and the id (rules out believing the label, or a planned test the check does not know)', async ({ id, date, week, location, block }) => {
		const { run, problems } = await ask(week, date, location, session(date, week, location, [easyRun], [id]), session(date, week, location, block.prescriptions, [id]));
		expect(run.attempts).toBe(2);
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain(date);
		expect(problems[0]).toContain(id);
	});

	it('two labels, one with its work: only the other is named (rules out judging a session by any one of its tests)', async () => {
		const date = '2027-02-23';
		const dips: Prescription = { kind: 'maxReps', movement: 'dip' };
		const { run, problems } = await ask(13, date, 'home', session(date, 13, 'home', [dips], ['max-ring-dips', 'max-hspu']), session(date, 13, 'home', [dips], ['max-ring-dips']));
		expect(run.attempts).toBe(2);
		expect(problems.join('\n')).toContain('max-hspu');
		expect(problems.join('\n')).not.toContain('max-ring-dips');
	});
});

const sets = (movement: 'pull_up' | 'dip' | 'hspu' | 'thruster' | 'clean_and_jerk', count: number, reps: number, load?: number): Prescription => ({ kind: 'fixedSets', movement, sets: count, reps, ...(load ? { load } : {}) });
const fives = (lift: 'back_squat' | 'shoulder_press' | 'deadlift', trainingMax: number): Prescription => ({ kind: 'percentSets', lift, trainingMax, sets: [0.65, 0.75, 0.85].map((pct) => ({ pct, reps: 5, amrap: false })) });
const distance = (movement: 'row' | 'run', meters: number, rounds = 1): Prescription => ({ kind: 'forTime', rounds, movements: [{ movement, meters }] });

const training: [string, string, Location, Prescription[]][] = [
	['row-5k', '5 rounds of 1,000 m', 'rec', [distance('row', 1000, 5)]],
	['row-5k', '2,000 m for time', 'rec', [distance('row', 2000)]],
	['row-5k', '5 x 1,000 m intervals', 'rec', [{ kind: 'intervals', rounds: 5, restSeconds: 90, movements: [{ movement: 'row', meters: 1000 }] }]],
	['row-5k', 'a 5,000 m run', 'rec', [distance('run', 5000)]],
	['run-400m', '4 rounds of 400 m', 'home', [distance('run', 400, 4)]],
	['mile-time-trial', '1,200 m for time', 'home', [distance('run', 1200)]],
	['strict-pullups-max', '5 x 6 pull-ups', 'home', [sets('pull_up', 5, 6)]],
	['max-ring-dips', '3 x 6 dips', 'home', [sets('dip', 3, 6)]],
	['max-hspu', '3 x 5 handstand push-ups', 'home', [sets('hspu', 3, 5)]],
	['crossfit-total', 'three lifts sharing a day, in fives at 65-85%', 'home', [fives('back_squat', 215), fives('shoulder_press', 135), fives('deadlift', 280)]],
	['diane', 'deadlift fives, then 3 x 5 handstand push-ups', 'home', [fives('deadlift', 280), sets('hspu', 3, 5)]],
	['fran', '3 x 8 light thrusters, then 3 x 5 pull-ups', 'home', [sets('thruster', 3, 8, 65), sets('pull_up', 3, 5)]],
	['grace', '5 x 3 clean and jerks', 'home', [sets('clean_and_jerk', 5, 3, 115)]]
];

// why: each is a session the coach may well write, and passes without the label, so only the label is at fault
describe("training made of a test's own movements is not that test", () => {
	it.each(training)('%s on %s is refused by date and id, and accepted unlabelled (rules out matching a test by its movements alone, or a distance by its total)', async (id, _what, location, work) => {
		const week = 9;
		const date = '2027-01-27';
		const plain = session(date, week, location, work);
		expect((await ask(week, date, location, plain)).run.attempts).toBe(1);
		const { run, problems } = await ask(week, date, location, session(date, week, location, work, [id]), plain);
		expect(run.attempts).toBe(2);
		expect(problems.join('\n')).toContain(id);
		expect(problems.join('\n')).toContain(date);
	});
});
