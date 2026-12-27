import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocationCalendar } from '#lib/domain/locations.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { coach, readDocs, testProblems, validationProblems, weekDays } from './head-coach.ts';
import { plannedTestWork, testBlock } from './fixtures/planned-tests.ts';
import { withTimedHolds } from './fixtures/timed-holds.ts';
import { buildMessage, plannedTests, weekMonday, type CoachRequest } from './head-coach/context.ts';

// why: no model calls; the gateway answers from a queue, so coach() runs its real validate-and-retry loop offline
const gateway = vi.hoisted(() => ({ answers: [] as unknown[], messages: [] as string[] }));
vi.mock('./head-coach/gateway.ts', () => ({
	viaGateway: () => true,
	runGateway: async (message: string) => {
		gateway.messages.push(message);
		return { output: { sessions: gateway.answers.shift() }, costUsd: 0, seconds: 0, generationId: undefined };
	}
}));

// why: real data, the block plan's weeks frozen as fixtures (identical to plan/week-NN.json on 2026-12-16) and the coach's live rewrite of week 2
const week = (name: string): PlanSession[] => PlanWeek.parse(JSON.parse(readFileSync(new URL(`fixtures/coach-tick/${name}`, import.meta.url), 'utf8')));
const week2 = week('plan-week-02.json');
// why: re-prescribed for timed holds: its plank and L-sit are written as holdSets, or validation would refuse the week for its holds and no claim about tests could be judged
const coachWeek2 = withTimedHolds(week('coach-week-02.json'));
const week3 = week('plan-week-03.json');
const week4 = week('plan-week-04.json');
const week12 = week('plan-week-12.json');
const week13 = week('plan-week-13.json');
const docs = readDocs('.');
const home = {};
const between = (text: string, open: string, close: string) => {
	const start = text.indexOf(open);
	const end = text.indexOf(close, start);
	return start < 0 || end < 0 ? '' : text.slice(start, end);
};
const request = (n: number, over: Partial<CoachRequest> = {}): CoachRequest => {
	const monday = weekMonday('2026-11-30', n);
	return { week: n, monday, days: weekDays(monday, home), prior: [], mode: 'write', ...over } as CoachRequest;
};
const withTests = (sessions: PlanSession[], date: string, tests: string[] | undefined): PlanSession[] =>
	sessions.map((s) => (s.date === date ? { ...s, tests } : s));

describe('plannedTests lists the sessions holding tests, with exact ids (real plan weeks)', () => {
	it('week 4: only the mile test on 2026-12-23, id mile-time-trial (rules out listing sessions with no tests, or renaming ids)', () => {
		expect(plannedTests(week4)).toEqual([{ date: '2026-12-23', title: 'Mile test', ids: ['mile-time-trial'] }]);
	});

	it('week 12: crossfit-total with strict-pullups-max, and run-10k (rules out dropping one of a two-test session)', () => {
		expect(plannedTests(week12)).toEqual([
			{ date: '2027-02-15', title: 'CrossFit Total + Pull-up max', ids: ['crossfit-total', 'strict-pullups-max'] },
			{ date: '2027-02-20', title: '10k', ids: ['run-10k'] }
		]);
	});

	it('week 13: all four test sessions, each with every id (rules out keeping only the first id of a multi-test session)', () => {
		expect(plannedTests(week13).map((t) => [t.date, t.ids])).toEqual([
			['2027-02-22', ['assault-bike-2mi']],
			['2027-02-23', ['max-hspu', 'max-ring-dips', 'max-l-sit']],
			['2027-02-25', ['mile-time-trial']],
			['2027-02-27', ['run-400m', 'grace']]
		]);
	});

	it('a week with no tests yields none (rules out inventing tests)', () => {
		expect(week3.some((s) => s.tests?.length)).toBe(false);
		expect(plannedTests(week3)).toEqual([]);
	});

	it('from 2027-02-25 keeps only the tests on or after that day, including that day (rules out ignoring from, or treating it as exclusive)', () => {
		expect(plannedTests(week13, '2027-02-25').map((t) => t.date)).toEqual(['2027-02-25', '2027-02-27']);
		expect(plannedTests(week13, '2027-02-28')).toEqual([]);
	});
});

describe('buildMessage hands the coach the planned tests and their exact ids', () => {
	it('week 12 write: every id appears, quoted, with its date (rules out a prompt that names tests loosely, inviting guesses like 10k-run)', () => {
		const message = buildMessage(request(12, { tests: plannedTests(week12) }), docs);
		for (const id of ['crossfit-total', 'strict-pullups-max', 'run-10k']) expect(message, id).toContain(`"${id}"`);
		expect(message).toContain('2027-02-15');
		expect(message).toContain('2027-02-20');
	});

	it('week 4 write: names mile-time-trial and no test the week does not plan (rules out prompting the whole block’s tests)', () => {
		const message = buildMessage(request(4, { tests: plannedTests(week4) }), docs);
		expect(message).toContain('"mile-time-trial"');
		for (const id of ['run-10k', 'crossfit-total', 'assault-bike-2mi', 'max-hspu']) expect(message, id).not.toContain(id);
	});

	it('no tests carried: the message is the same as with an empty list and names no test id (rules out a tests section, or a standing instruction, when none is planned)', () => {
		const none = buildMessage(request(3), docs);
		expect(buildMessage(request(3, { tests: [] }), docs)).toBe(none);
		expect(none).not.toContain('mile-time-trial');
		expect(none.length).toBeLessThan(buildMessage(request(3, { tests: plannedTests(week4) }), docs).length);
	});

	it('week 13 revise from 2027-02-25: the tests it asks to keep are only 02-25 and 02-27 (rules out demanding tests already behind the athlete)', () => {
		const tests = plannedTests(week13, '2027-02-25');
		const none = buildMessage(request(13, { mode: 'revise', current: week13, note: 'n' }), docs);
		const message = buildMessage(request(13, { mode: 'revise', current: week13, note: 'n', tests }), docs);
		// why: the current week's JSON already carries every id, so compare only what the tests add to the message
		const added = addedText(none, message);
		expect(added).toContain('"mile-time-trial"');
		expect(added).toContain('"grace"');
		expect(added).not.toContain('assault-bike-2mi');
		expect(added).not.toContain('max-ring-dips');
	});
});

function addedText(before: string, after: string): string {
	let start = 0;
	while (start < before.length && before[start] === after[start]) start++;
	let end = 0;
	while (end < before.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
	return after.slice(start, after.length - end);
}

describe('testProblems names every planned id missing from the returned week', () => {
	it('the week returned as planned has no problems (rules out a check that always fails)', () => {
		expect(testProblems(plannedTests(week13), week13)).toEqual([]);
		expect(testProblems(plannedTests(week12), week12)).toEqual([]);
	});

	it('week 12 with the guessed id 10k-run for run-10k: one problem, naming run-10k (rules out accepting a guessed id)', () => {
		const problems = testProblems(plannedTests(week12), withTests(week12, '2027-02-20', ['10k-run']));
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain('run-10k');
	});

	it('week 13 with only the first id of each multi-test session: names grace, max-ring-dips and max-l-sit (rules out checking only the first id)', () => {
		const firstOnly = week13.map((s) => (s.tests?.length ? { ...s, tests: s.tests.slice(0, 1) } : s));
		const problems = testProblems(plannedTests(week13), firstOnly).join('\n');
		for (const id of ['grace', 'max-ring-dips', 'max-l-sit']) expect(problems, id).toContain(id);
		for (const id of ['run-400m', 'max-hspu', 'mile-time-trial', 'assault-bike-2mi']) expect(problems, id).not.toContain(`"${id}"`);
		expect(testProblems(plannedTests(week13), firstOnly)).toHaveLength(3);
	});

	it('the real coach rewrite of week 2 lost max-hspu, max-ring-dips and max-l-sit: all three are named (real regression)', () => {
		const problems = testProblems(plannedTests(week2), coachWeek2).join('\n');
		for (const id of ['max-hspu', 'max-ring-dips', 'max-l-sit']) expect(problems, id).toContain(id);
		expect(problems).not.toContain('"fran"');
	});

	it('the mile test moved from 2026-12-23 to another day of week 4 is accepted (rules out pinning a test to its planned day)', () => {
		const moved = week4.map((s) => (s.date === '2026-12-23' ? { ...s, tests: undefined } : s.date === '2026-12-24' ? { ...s, tests: ['mile-time-trial'] } : s));
		expect(moved.some((s) => s.date === '2026-12-24')).toBe(true);
		expect(testProblems(plannedTests(week4), moved)).toEqual([]);
	});

	it('a session with its tests removed is a problem (rules out only checking sessions that still have a tests field)', () => {
		expect(testProblems(plannedTests(week4), withTests(week4, '2026-12-23', undefined))).toHaveLength(1);
	});

	it('a revision returning only 02-25 onward, tests intact, passes against the tests from 02-25 (rules out demanding tests before the revision’s from date)', () => {
		const revised = week13.filter((s) => s.date >= '2027-02-25');
		expect(testProblems(plannedTests(week13, '2027-02-25'), revised)).toEqual([]);
		expect(testProblems(plannedTests(week13), revised).length).toBeGreaterThan(0);
	});

	it('nothing planned: no problems, whatever is returned (rules out a check that demands tests in a week without any)', () => {
		expect(testProblems([], week3)).toEqual([]);
		expect(testProblems([], [])).toEqual([]);
	});
});

// why: the model's answers here are the coach's real week 2 (it passes every other check on that day's calendar); the generated plan weeks predate the rest and RPE rules, so they cannot stand in for a model answer
const calendar = LocationCalendar.parse(JSON.parse(readFileSync(new URL('fixtures/coach-tick/locations.json', import.meta.url), 'utf8')));
const week2Tests = plannedTests(week2);
// why: the real rewrite with its lost tests put back, their work included, all on 12-11: 12-08 to 12-10 are away from home, at a gym or on paths where handstand push-ups cannot be done
const lost = ['max-hspu', 'max-ring-dips', 'max-l-sit'];
const testWork = plannedTestWork('e2e/fixtures/plan');
const keeping = (ids: string[]) => withTests(coachWeek2, '2026-12-11', ids).map((s) => (s.date === '2026-12-11' ? { ...s, blocks: [...s.blocks, ...ids.map((id) => testBlock(testWork, id))] } : s));
const week2Kept = keeping(lost);
const coachRequest = (over: Partial<CoachRequest> = {}): CoachRequest => {
	const monday = weekMonday('2026-11-30', 2);
	return { week: 2, monday, days: weekDays(monday, calendar), prior: [], mode: 'write', ...over } as CoachRequest;
};

describe('coach() treats a missing test as a validation problem: one retry, then the run fails', () => {
	beforeEach(() => {
		gateway.answers = [];
		gateway.messages = [];
	});

	it('preconditions: both answers pass every other check, and differ only in their tests and the work of those tests', () => {
		expect(validationProblems(coachWeek2, calendar)).toEqual([]);
		expect(validationProblems(week2Kept, calendar)).toEqual([]);
		expect(testProblems(week2Tests, week2Kept)).toEqual([]);
	});

	it('first answer is the real rewrite that lost three tests, second keeps them: resolves on attempt 2 with the kept week, and the retry message names each lost id (rules out publishing a week that lost its tests)', async () => {
		gateway.answers = [coachWeek2, week2Kept];
		const run = await coach(coachRequest({ tests: week2Tests }), docs, calendar, 'test/model');
		expect(run.attempts).toBe(2);
		expect(run.sessions.flatMap((s) => s.tests ?? [])).toEqual(['fran', 'max-hspu', 'max-ring-dips', 'max-l-sit']);
		expect(gateway.messages).toHaveLength(2);
		const retry = between(gateway.messages[1]!, 'failed validation', 'Return the corrected week');
		for (const id of ['max-hspu', 'max-ring-dips', 'max-l-sit']) expect(retry, id).toContain(id);
	});

	it('first answer guesses hspu-max for max-hspu: it is retried (rules out accepting a guessed id)', async () => {
		gateway.answers = [withTests(week2Kept, '2026-12-11', ['hspu-max', 'max-ring-dips', 'max-l-sit']), week2Kept];
		const run = await coach(coachRequest({ tests: week2Tests }), docs, calendar, 'test/model');
		expect(run.attempts).toBe(2);
	});

	it('both answers keep only the first id of the session that holds three tests: rejects after exactly two calls (rules out checking only the first id, publishing, or retrying forever)', async () => {
		const firstOnly = withTests(week2Kept, '2026-12-11', ['max-hspu']);
		gateway.answers = [firstOnly, firstOnly, week2Kept];
		await expect(coach(coachRequest({ tests: week2Tests }), docs, calendar, 'test/model')).rejects.toThrow();
		expect(gateway.messages).toHaveLength(2);
	});

	it('no tests in the request: the rewrite without them is accepted first time (rules out demanding tests that are not planned)', async () => {
		gateway.answers = [coachWeek2];
		const run = await coach(coachRequest(), docs, calendar, 'test/model');
		expect(run.attempts).toBe(1);
	});

	it('a revision from 12-09 asks only for the 12-10 tests: the days from 12-09 with them kept on 12-11 are accepted first time (rules out demanding fran and max-hspu, already behind the athlete)', async () => {
		const tests = plannedTests(week2, '2026-12-09');
		expect(tests.flatMap((t) => t.ids)).toEqual(['max-ring-dips', 'max-l-sit']);
		gateway.answers = [keeping(['max-ring-dips', 'max-l-sit']).filter((s) => s.date >= '2026-12-09')];
		const run = await coach(coachRequest({ mode: 'revise', current: coachWeek2, note: 'n', tests }), docs, calendar, 'test/model');
		expect(run.attempts).toBe(1);
	});
});
