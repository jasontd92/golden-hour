import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocationCalendar } from '#lib/domain/locations.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { coach, readDocs, timeTrialCapProblems, validationProblems, weekDays } from './head-coach.ts';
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
// why: re-prescribed for timed holds: its plank and L-sit are written as holdSets, or validation would refuse the week for its holds and no claim about caps could be judged
const coachWeek2 = withTimedHolds(week('coach-week-02.json'));
const week4 = week('plan-week-04.json');
const week8 = week('plan-week-08.json');
const week12 = week('plan-week-12.json');
const week13 = week('plan-week-13.json');
const docs = readDocs('.');
const home = {};

const on = (sessions: PlanSession[], date: string): PlanSession => {
	const found = sessions.find((s) => s.date === date);
	if (!found) throw new Error(`no session on ${date}`);
	return found;
};
// why: the fault the live coach made: the time trial's own forTime prescription given a cap
const capTimeTrial = (session: PlanSession, minutes = 12): PlanSession => ({
	...session,
	blocks: session.blocks.map((b) => ({ ...b, prescriptions: b.prescriptions.map((p) => (p.kind === 'forTime' && p.timeCapMinutes === undefined ? { ...p, timeCapMinutes: minutes } : p)) }))
});
const forTimes = (session: PlanSession) => session.blocks.flatMap((b) => b.prescriptions).filter((p) => p.kind === 'forTime');

const request = (n: number, over: Partial<CoachRequest> = {}): CoachRequest => {
	const monday = weekMonday('2026-11-30', n);
	return { week: n, monday, days: weekDays(monday, home), prior: [], mode: 'write', ...over } as CoachRequest;
};
// why: the current week's JSON and the docs already mention timeCapMinutes and test ids, so look only at what the planned tests add
function addedText(before: string, after: string): string {
	let start = 0;
	while (start < before.length && before[start] === after[start]) start++;
	let end = 0;
	while (end < before.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
	return after.slice(start, after.length - end);
}
const testsAdded = (n: number, sessions: PlanSession[], over: Partial<CoachRequest> = {}, from = '') =>
	addedText(buildMessage(request(n, over), docs), buildMessage(request(n, { ...over, tests: plannedTests(sessions, from) }), docs));
const capLines = (text: string) => text.split('\n').filter((line) => line.includes('timeCapMinutes'));

describe('the coach prompt names the planned time trials and says they carry no timeCapMinutes (real plan weeks)', () => {
	it('week 4 write: one line names mile-time-trial and timeCapMinutes (rules out a prompt that never tells the coach a time trial is uncapped)', () => {
		const lines = capLines(testsAdded(4, week4));
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain('mile-time-trial');
	});

	it('week 8 write: one line names both run-400m and row-5k (rules out listing only the three trials the app spec covers)', () => {
		const lines = capLines(testsAdded(8, week8));
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain('run-400m');
		expect(lines[0]).toContain('row-5k');
	});

	it('week 12 write: the line names run-10k but not crossfit-total or strict-pullups-max (rules out calling every planned test a time trial)', () => {
		const lines = capLines(testsAdded(12, week12));
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain('run-10k');
		expect(lines[0]).not.toContain('crossfit-total');
		expect(lines[0]).not.toContain('strict-pullups-max');
	});

	it('week 13 write: one line for all three trials, not grace or the skill maxes (rules out a line per trial, or naming the whole 400 + Grace session uncapped)', () => {
		const lines = capLines(testsAdded(13, week13));
		expect(lines).toHaveLength(1);
		for (const id of ['assault-bike-2mi', 'mile-time-trial', 'run-400m']) expect(lines[0], id).toContain(id);
		for (const id of ['grace', 'max-hspu', 'max-ring-dips', 'max-l-sit']) expect(lines[0], id).not.toContain(id);
	});

	it('week 13 revise from 2027-02-25: the line names the mile and the 400 but not the bike already behind the athlete (rules out naming trials from the whole block or the whole week)', () => {
		const lines = capLines(testsAdded(13, week13, { mode: 'revise', current: week13, note: 'n' }, '2027-02-25'));
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain('mile-time-trial');
		expect(lines[0]).toContain('run-400m');
		expect(lines[0]).not.toContain('assault-bike-2mi');
	});

	it('week 2 plans tests but no time trial (fran, max-hspu, ring dips, L-sit): the tests add no cap line and no "time trial" (rules out a standing line whenever any test is planned)', () => {
		const added = testsAdded(2, week2);
		expect(added).toContain('"fran"');
		expect(capLines(added)).toEqual([]);
		expect(added.toLowerCase()).not.toContain('time trial');
	});
	// why: a week with no tests gets no tests section at all; head-coach-tests.spec.ts proves that ("no tests carried")
});

describe('timeTrialCapProblems flags a capped time trial and nothing else (real plan sessions)', () => {
	const trials: [string, PlanSession, string][] = [
		['week 4 mile', on(week4, '2026-12-23'), 'mile-time-trial'],
		['week 8 400', on(week8, '2027-01-20'), 'run-400m'],
		['week 8 row 5k', on(week8, '2027-01-22'), 'row-5k'],
		['week 12 10k', on(week12, '2027-02-20'), 'run-10k'],
		['week 13 bike 2 mi', on(week13, '2027-02-22'), 'assault-bike-2mi'],
		['week 13 mile', on(week13, '2027-02-25'), 'mile-time-trial']
	];

	it.each(trials)('%s as planned: no cap, no problem (rules out a check that fires on any time trial)', (_name, session, id) => {
		expect(session.tests).toEqual([id]);
		expect(forTimes(session).length).toBeGreaterThan(0);
		expect(timeTrialCapProblems(session)).toEqual([]);
	});

	it.each(trials)('%s with its forTime capped: one problem naming its date and %s (rules out checking only the mile, 400 and 10k the app spec covers)', (_name, session, id) => {
		const problems = timeTrialCapProblems(capTimeTrial(session));
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain(session.date);
		expect(problems[0]).toContain(id);
		expect(problems[0]).toContain('timeCapMinutes');
	});

	it('every session of the real weeks 4, 8, 12 and 13 passes as planned (rules out a check that would refuse the athlete’s own plan)', () => {
		expect([...week4, ...week8, ...week12, ...week13].flatMap(timeTrialCapProblems)).toEqual([]);
	});

	it('week 13 Saturday, run-400m + grace with Grace capped at 10: not flagged (rules out flagging any session holding a time trial and a cap)', () => {
		const saturday = on(week13, '2027-02-27');
		expect(saturday.tests).toEqual(['run-400m', 'grace']);
		expect(forTimes(saturday).some((p) => p.kind === 'forTime' && p.timeCapMinutes === 10)).toBe(true);
		expect(timeTrialCapProblems(saturday)).toEqual([]);
	});

	it('Fran, capped at 10, in the plan and in the coach’s rewrite: not flagged (rules out flagging every capped test)', () => {
		for (const fran of [on(week2, '2026-12-07'), on(coachWeek2, '2026-12-07')]) {
			expect(fran.tests).toEqual(['fran']);
			expect(timeTrialCapProblems(fran)).toEqual([]);
		}
	});

	it('the week 4 Metcon, capped at 8 with no tests: not flagged (rules out flagging every capped forTime)', () => {
		const metcon = on(week4, '2026-12-21');
		expect(metcon.tests ?? []).toEqual([]);
		expect(forTimes(metcon).some((p) => p.kind === 'forTime' && p.timeCapMinutes !== undefined)).toBe(true);
		expect(timeTrialCapProblems(metcon)).toEqual([]);
	});

	it('the week 4 mile with a capped forTime finisher added after the trial: flagged (rules out checking only the first forTime)', () => {
		const mile = on(week4, '2026-12-23');
		const finisher = on(week4, '2026-12-21').blocks.find((b) => b.prescriptions.some((p) => p.kind === 'forTime'))!;
		expect(timeTrialCapProblems({ ...mile, blocks: [...mile.blocks, finisher] })).toHaveLength(1);
	});

	it('validationProblems carries the problem: the capped mile adds exactly it to the week’s other problems (rules out a check never wired into validation)', () => {
		const capped = week4.map((s) => (s.date === '2026-12-23' ? capTimeTrial(s) : s));
		const before = validationProblems(week4, home);
		const after = validationProblems(capped, home);
		expect(after.filter((p) => !before.includes(p))).toEqual(timeTrialCapProblems(on(capped, '2026-12-23')));
	});
});

// why: the coach's real week 2 rewrite passes every other check; the real 400 block from week 8 is added to its 5 x 800 day as a run-400m test, since the generated plan weeks predate the rest and RPE rules and cannot stand in for a model answer
const calendar = LocationCalendar.parse(JSON.parse(readFileSync(new URL('fixtures/coach-tick/locations.json', import.meta.url), 'utf8')));
const block400 = on(week8, '2027-01-20').blocks.find((b) => b.prescriptions.some((p) => p.kind === 'forTime'))!;
const with400 = (minutes?: number): PlanSession[] =>
	coachWeek2.map((s) => {
		if (s.date !== '2026-12-09') return s;
		const trial = { ...s, tests: ['run-400m'], blocks: [...s.blocks, block400] };
		return minutes === undefined ? trial : capTimeTrial(trial, minutes);
	});
const coachRequest = (): CoachRequest => {
	const monday = weekMonday('2026-11-30', 2);
	return { week: 2, monday, days: weekDays(monday, calendar), prior: [], mode: 'write' } as CoachRequest;
};

describe('coach() retries a week whose time trial has a cap, then fails', () => {
	beforeEach(() => {
		gateway.answers = [];
		gateway.messages = [];
	});

	it('preconditions: the uncapped week passes every check, the capped one only fails the cap', () => {
		expect(validationProblems(with400(), calendar)).toEqual([]);
		const problems = validationProblems(with400(5), calendar);
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain('run-400m');
	});

	it('first answer caps the 400, second does not: resolves on attempt 2 with the uncapped week, and the retry message names the 400 and timeCapMinutes (rules out publishing a capped time trial, as the live coach did with the mile)', async () => {
		gateway.answers = [with400(5), with400()];
		const run = await coach(coachRequest(), docs, calendar, 'test/model');
		expect(run.attempts).toBe(2);
		expect(gateway.messages).toHaveLength(2);
		expect(forTimes(on(run.sessions, '2026-12-09')).every((p) => p.kind === 'forTime' && p.timeCapMinutes === undefined)).toBe(true);
		const retry = addedText(gateway.messages[0]!, gateway.messages[1]!);
		expect(retry).toContain('run-400m');
		expect(retry).toContain('timeCapMinutes');
	});

	it('both answers cap the 400: rejects after exactly two calls (rules out publishing on the last attempt, or retrying forever)', async () => {
		gateway.answers = [with400(5), with400(5), with400()];
		await expect(coach(coachRequest(), docs, calendar, 'test/model')).rejects.toThrow();
		expect(gateway.messages).toHaveLength(2);
	});

	it('the rewrite with Fran capped and no time trial is accepted first time (rules out retrying on a capped benchmark)', async () => {
		gateway.answers = [coachWeek2];
		const run = await coach(coachRequest(), docs, calendar, 'test/model');
		expect(run.attempts).toBe(1);
	});
});
