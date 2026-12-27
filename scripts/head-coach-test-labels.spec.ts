import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workout } from '#lib/domain/history.ts';
import type { LogRecord } from '#lib/domain/log.ts';
import { loggedHistory } from '#lib/domain/logged-results.ts';
import { MovementId } from '#lib/domain/movements.ts';
import { PlanWeek, type Location, type Prescription } from '#lib/domain/plan.ts';
import { plannedTestWork } from './fixtures/planned-tests.ts';
import { coach, evolution, weekDays } from './head-coach.ts';
import { stamp, weekMonday, type CoachRequest } from './head-coach/context.ts';

// why: no model calls; the gateway answers from a queue, so coach() runs its real validate-and-retry loop offline
const gateway = vi.hoisted(() => ({ answers: [] as unknown[], messages: [] as string[] }));
vi.mock('./head-coach/gateway.ts', () => ({
	viaGateway: () => true,
	runGateway: async (message: string) => {
		gateway.messages.push(message);
		if (gateway.answers.length === 0) throw new Error('test script ran out: more model calls than the test allowed');
		const next = gateway.answers.shift();
		return { output: { sessions: typeof next === 'function' ? (next as (message: string) => unknown)(message) : next }, costUsd: 0, seconds: 0 };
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

	it.each(['deadlift-tm-check', 'row-2k', 'Grace'])('"%s", which is not one of the 15 benchmarks, is refused by date and name, alone or beside a real one, and the same session is accepted without it (rules out checking only the ids the app knows, which let the real model\'s "deadlift-tm-check" through)', async (invented) => {
		const date = '2027-02-23';
		const dips: Prescription = { kind: 'maxReps', movement: 'dip' };
		for (const real of [[], ['max-ring-dips']]) {
			const { run, problems } = await ask(13, date, 'home', session(date, 13, 'home', [dips], [...real, invented]), session(date, 13, 'home', [dips], real.length > 0 ? real : undefined));
			expect(run.attempts).toBe(2);
			expect(problems).toHaveLength(1);
			expect(problems[0]).toContain(date);
			expect(problems[0]).toContain(`"${invented}"`);
		}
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

const holdsOf = (sets: number, seconds: number, secondsTo?: number): Prescription => ({ kind: 'holdSets', movement: 'l_sit', sets, seconds, ...(secondsTo ? { secondsTo } : {}) });
const fran: Prescription = { kind: 'forTime', rounds: 1, timeCapMinutes: 10, movements: [21, 15, 9].flatMap((reps) => [{ movement: 'thruster' as const, reps, load: 95 }, { movement: 'pull_up' as const, reps }]) };
const otherForms: [string, string, Prescription[], boolean][] = [
	['mile-time-trial', 'a mile written as 1,600 m', [distance('run', 1600)], true],
	['mile-time-trial', 'a mile written as 1,609 m', [distance('run', 1609)], true],
	['mile-time-trial', '1,500 m', [distance('run', 1500)], false],
	['fran', '21-15-9 with a 10 min cap', [fran], true],
	['fran', 'the round of 21 alone', [{ ...fran, movements: fran.movements.slice(0, 2) }], false],
	['max-l-sit', 'one held set', [holdsOf(1, 30)], true],
	['max-l-sit', '4 sets of 15-20 s', [holdsOf(4, 15, 20)], false]
];
describe('an honest way to write a test is accepted, and its near miss is not', () => {
	it.each(otherForms)('%s as %s: accepted is %4$s (rules out a check that knows only the block plan\'s own wording, or one so loose that practice passes)', async (id, _what, work, accepted) => {
		const date = '2027-01-27';
		const plain = session(date, 9, 'home', work);
		const { run, problems } = await ask(9, date, 'home', session(date, 9, 'home', work, [id]), plain);
		expect(run.attempts).toBe(accepted ? 1 : 2);
		expect(problems.map((p) => p.includes(id) && p.includes(date))).toEqual(accepted ? [] : [true]);
	});
});

const totalMaxes = { back_squat: 245, shoulder_press: 135, deadlift: 315 };
type TotalLift = keyof typeof totalMaxes;
const fixedSingles = (movement: TotalLift): Prescription => ({ kind: 'fixedSets', movement, sets: 3, reps: 1, load: totalMaxes[movement] });
const percentSingles = (lift: TotalLift): Prescription => ({ kind: 'percentSets', lift, trainingMax: totalMaxes[lift], sets: [0.9, 0.95, 1].map((pct) => ({ pct, reps: 1, amrap: false })) });
const catalog = [{ id: 'crossfit-total', name: 'CrossFit Total', score: { type: 'load_lb' } }] as unknown as Workout[];

describe('the total is accepted only in the form the app can total', () => {
	it.each<[string, [TotalLift, (lift: TotalLift) => Prescription][], number | undefined]>([
		['fixedSets singles of all three lifts', [['back_squat', fixedSingles], ['shoulder_press', fixedSingles], ['deadlift', fixedSingles]], 695],
		['percentSets singles of all three lifts', [['back_squat', percentSingles], ['shoulder_press', percentSingles], ['deadlift', percentSingles]], undefined],
		['the deadlift alone in percentSets', [['back_squat', fixedSingles], ['shoulder_press', fixedSingles], ['deadlift', percentSingles]], undefined],
		['the press left out', [['back_squat', fixedSingles], ['deadlift', fixedSingles]], undefined]
	])('%s: accepted exactly when the same singles, logged, give a crossfit-total result (rules out accepting singles of any kind, which the athlete lifts and Progress never shows)', async (_what, lifts, total) => {
		const date = '2027-01-27';
		const work = lifts.map(([lift, write]) => write(lift));
		const labelled = session(date, 9, 'home', work, ['crossfit-total']);
		const singles = lifts.map(([movement], prescriptionIndex): LogRecord => ({
			id: `01938a5e-0000-7000-8000-${String(prescriptionIndex + 1).padStart(12, '0')}`,
			sessionDate: date,
			blockIndex: 0,
			prescriptionIndex,
			setIndex: 0,
			movement,
			load: totalMaxes[movement],
			reps: 1,
			loggedAt: `${date}T09:00:00.000-07:00`,
			deviceId: 'phone',
			revision: 1
		}));
		expect(loggedHistory(PlanWeek.parse(stamp(evolution, [labelled])), singles, catalog).results.map((r) => r.value)).toEqual(total === undefined ? [] : [total]);
		const { run, problems } = await ask(9, date, 'home', labelled, session(date, 9, 'home', work));
		expect(run.attempts).toBe(total === undefined ? 2 : 1);
		expect(problems.map((p) => p.includes('crossfit-total') && p.includes(date))).toEqual(total === undefined ? [true] : []);
	});
});

// why: a reader that knows the schema and nothing about any test, so whatever the message leaves out is missing from its answer
function asTold(words: string): Prescription[] {
	const movements = words.split(/[^a-z_]+/).filter((w): w is MovementId => MovementId.safeParse(w).success);
	const number = (pattern: RegExp) => Number(pattern.exec(words)?.[1] ?? 0);
	const meters = number(/([\d,.]+) m\b/);
	const reps = number(/(\d+) reps of each/);
	if (movements.length === 0) throw new Error(`no movement named: ${words}`);
	if (words.includes('maxReps')) return movements.map((movement) => ({ kind: 'maxReps', movement }));
	if (words.includes('holdSets')) return movements.map((movement) => ({ kind: 'holdSets', movement, sets: number(/sets (\d+)/) || 3, seconds: 20 }));
	if (words.includes('fixedSets')) return movements.map((movement) => ({ kind: 'fixedSets', movement, sets: 3, reps: number(/fixedSets of (\d+) rep/) || 5 }));
	if (words.includes('intervals')) return [{ kind: 'intervals', rounds: 3, restSeconds: 60, movements: movements.map((movement) => ({ movement, seconds: 60 })) }];
	if (words.includes('forTime')) return [{ kind: 'forTime', rounds: number(/rounds (\d+)/) || (meters ? 3 : 1), movements: movements.map((movement) => (meters ? { movement, meters } : { movement, reps: reps || 10 })) }];
	throw new Error(`no form named: ${words}`);
}

describe("the coach's first message says what each demanded test needs, in words the check accepts", () => {
	const days = [...Map.groupBy(planned, (t) => t.date)].map(([date, tests]) => ({ date, week: tests[0]!.week, location: tests[0]!.location, ids: tests.map((t) => t.id) }));

	it('the days below ask for all 15 tests', () => {
		expect(new Set(days.flatMap((d) => d.ids)).size).toBe(15);
	});

	it.each(days)('$ids on $date: a week written from those words alone is accepted the first time (rules out saying it only on the retry, leaving a test out, or words that ask for something the check refuses)', async ({ date, week, location, ids }) => {
		const monday = weekMonday('2026-11-30', week);
		const calendar = { [date]: location };
		gateway.answers = [
			(message: string) => {
				const told = message.split('<tests>\n')[1]?.split('\n</tests>')[0]?.split('\n') ?? [];
				const work = ids.flatMap((id) => asTold(told.find((line) => line.startsWith(`${id}: `))?.slice(id.length + 2) ?? `nothing said of ${id}`));
				return [session(date, week, location, work, ids)];
			}
		];
		const run = await coach({ week, monday, days: weekDays(monday, calendar), prior: [], mode: 'write', tests: [{ date, title: 'Test day', ids }] } as CoachRequest, docs, calendar, 'test/model');
		expect(run.attempts).toBe(1);
	});
});
