import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mainLifts } from '#lib/domain/evolution.ts';
import { LocationCalendar } from '#lib/domain/locations.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { plannedTestWork, testBlock } from './fixtures/planned-tests.ts';

// why: no model calls; the gateway answers from a queue, so coach() runs its real validate-and-retry loop offline
const gateway = vi.hoisted(() => ({ answers: [] as unknown[], messages: [] as string[] }));
vi.mock('./head-coach/gateway.ts', () => ({
	viaGateway: () => true,
	runGateway: async (message: string) => {
		gateway.messages.push(message);
		if (gateway.answers.length === 0) throw new Error('test script ran out: more model calls than the test allowed');
		return { output: { sessions: gateway.answers.shift() }, costUsd: 0, seconds: 0, generationId: undefined };
	}
}));

const { coach, liftProblems, readDocs, testProblems, validationProblems, weekDays } = await import('./head-coach.ts');
const { buildMessage, liftsAhead, liftsOf, plannedTests, weekMonday } = await import('./head-coach/context.ts');
type CoachRequest = import('./head-coach/context.ts').CoachRequest;

const parse = (file: string): PlanSession[] => PlanWeek.parse(JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')));
// why: real data. The coach's live week 2 (squat 12-07, press 12-10, deadlift 12-11), the block plan's week 2 (tests on 12-07, 12-08, 12-10), and two real gpt-6.1-terra answers to the revise-w02-time-off eval (from 2026-12-10), frozen from evals/coach/results.jsonl: round2 (line 285) moved the press onto 12-08, round2d (line 338) kept press and deadlift on 12-11
const coachWeek2 = parse('fixtures/coach-tick/coach-week-02.json');
const planWeek2 = parse('fixtures/coach-tick/plan-week-02.json');
const terraPressMoved = parse('fixtures/coach-keep-lifts/terra-press-moved-to-1208.json');
const terraKept = parse('fixtures/coach-keep-lifts/terra-kept-on-1211.json');
const calendar = LocationCalendar.parse(JSON.parse(readFileSync(new URL('fixtures/coach-tick/locations.json', import.meta.url), 'utf8')));
const docs = readDocs('.');
const from = '2026-12-10';
const monday = weekMonday('2026-11-30', 2);
const revise = (over: Partial<CoachRequest> = {}): CoachRequest =>
	({ week: 2, monday, days: weekDays(monday, calendar), prior: [], mode: 'revise', current: coachWeek2, note: 'Time off on 2026-12-10.', ...over }) as CoachRequest;
const liftDays = (sessions: PlanSession[], lift: string) => sessions.filter((s) => liftsOf(s).includes(lift)).map((s) => s.date);
const between = (text: string, open: string, close: string) => {
	const start = text.indexOf(open);
	const end = text.indexOf(close, start);
	return start < 0 || end < 0 ? '' : text.slice(start, end);
};
function addedText(before: string, after: string): string {
	let start = 0;
	while (start < before.length && before[start] === after[start]) start++;
	let end = 0;
	while (end < before.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
	return after.slice(start, after.length - end);
}

describe('fixture preconditions (real data)', () => {
	it('coach week 2 puts back_squat on 12-07, shoulder_press on 12-10, deadlift on 12-11', () => {
		expect(liftDays(coachWeek2, 'back_squat')).toEqual(['2026-12-07']);
		expect(liftDays(coachWeek2, 'shoulder_press')).toEqual(['2026-12-10']);
		expect(liftDays(coachWeek2, 'deadlift')).toEqual(['2026-12-11']);
	});

	it('both Terra answers pass every other check on the real calendar; one has the press on 12-08, the other on 12-11', () => {
		expect(validationProblems(terraPressMoved, calendar)).toEqual([]);
		expect(validationProblems(terraKept, calendar)).toEqual([]);
		expect(liftDays(terraPressMoved, 'shoulder_press')).toEqual(['2026-12-08']);
		expect(liftDays(terraKept, 'shoulder_press')).toEqual(['2026-12-11']);
		expect(liftDays(terraPressMoved, 'deadlift')).toEqual(['2026-12-11']);
	});
});

describe('liftsAhead lists the main lifts still ahead of the change, plus missed ones, in mainLifts order', () => {
	it('from 12-10: shoulder_press and deadlift, not back_squat (rules out listing the whole week, or treating from as exclusive and dropping the 12-10 press)', () => {
		expect(liftsAhead(coachWeek2, '2026-12-10')).toEqual(['shoulder_press', 'deadlift']);
	});

	it('from 12-11: only deadlift; from 12-12: none (rules out ignoring from)', () => {
		expect(liftsAhead(coachWeek2, '2026-12-11')).toEqual(['deadlift']);
		expect(liftsAhead(coachWeek2, '2026-12-12')).toEqual([]);
	});

	it('from 12-07: all three, each once, in mainLifts order (rules out duplicates from a lift written in two blocks, or date order)', () => {
		expect(liftsAhead(coachWeek2, '2026-12-07')).toEqual([...mainLifts]);
	});

	it('a missed back_squat from 12-11 comes first, as in mainLifts, not appended (rules out missed-lifts-last ordering, or ignoring missed)', () => {
		expect(liftsAhead(coachWeek2, '2026-12-11', ['back_squat'])).toEqual(['back_squat', 'deadlift']);
	});

	it('a missed lift already ahead is listed once (rules out concatenating missed onto ahead)', () => {
		expect(liftsAhead(coachWeek2, '2026-12-10', ['deadlift', 'shoulder_press'])).toEqual(['shoulder_press', 'deadlift']);
	});

	it('a missed movement that is not a main lift is not demanded (rules out passing missed through unfiltered)', () => {
		expect(liftsAhead(coachWeek2, '2026-12-12', ['front_squat'])).toEqual([]);
	});
});

describe('buildMessage carries a keep_lifts section naming the kept lifts, and nothing when there are none', () => {
	const base = buildMessage(revise({ from }), docs);

	it('keepLifts [shoulder_press, deadlift]: the added text is a keep_lifts section naming both and not back_squat (rules out a prompt without the rule, or one naming every main lift)', () => {
		const added = addedText(base, buildMessage(revise({ from, keepLifts: ['shoulder_press', 'deadlift'] }), docs));
		expect(added).toContain('keep_lifts');
		expect(added).toContain('shoulder_press');
		expect(added).toContain('deadlift');
		expect(added).not.toContain('back_squat');
	});

	it('keepLifts [] gives the same message as no keepLifts, with no keep_lifts tag (rules out an empty section or a standing instruction)', () => {
		expect(buildMessage(revise({ from, keepLifts: [] }), docs)).toBe(base);
		expect(base).not.toContain('keep_lifts');
	});
});

describe('liftProblems names each missing lift, and demands nothing of an empty answer', () => {
	it('the coach week keeping all three: no problems (rules out a check that always fails)', () => {
		expect(liftProblems([...mainLifts], coachWeek2)).toEqual([]);
	});

	it('the real Terra answer from 12-11 on misses back_squat only: one problem naming back_squat (rules out a check that names lifts that are present)', () => {
		const problems = liftProblems(['back_squat', 'shoulder_press', 'deadlift'], terraKept);
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain('back_squat');
	});

	it('two lifts missing: two problems, one per lift (rules out stopping at the first missing lift)', () => {
		const deadliftOnly = terraKept.map((s) => ({ ...s, blocks: s.blocks.map((b) => ({ ...b, prescriptions: b.prescriptions.filter((p) => !(p.kind === 'percentSets' && p.lift === 'shoulder_press')) })) }));
		expect(liftDays(deadliftOnly, 'shoulder_press')).toEqual([]);
		const problems = liftProblems(['back_squat', 'shoulder_press', 'deadlift'], deadliftOnly);
		expect(problems).toHaveLength(2);
		expect(problems.join('\n')).toContain('back_squat');
		expect(problems.join('\n')).toContain('shoulder_press');
	});

	it('no sessions returned (every day ahead is off): no problems, whatever is kept (rules out demanding a lift with nowhere to put it)', () => {
		expect(liftProblems(['shoulder_press', 'deadlift'], [])).toEqual([]);
	});

	it('nothing to keep: no problems (rules out a check that demands lifts the request did not)', () => {
		expect(liftProblems([], terraKept)).toEqual([]);
	});
});

describe('a revise prompt names its from date; without from it is unchanged', () => {
	it('from 2026-12-10: "Return only the sessions from 2026-12-10 onward" (rules out the old undated "from the change onward")', () => {
		const message = buildMessage(revise({ from }), docs);
		expect(message).toContain('Return only the sessions from 2026-12-10 onward');
		expect(message).not.toContain('from the change onward');
	});

	it('no from (the CLI): still "from the change onward" (rules out inventing a date or dropping the instruction)', () => {
		expect(buildMessage(revise(), docs)).toContain('Return only the sessions from the change onward');
	});
});

describe('coach() retries once when a kept lift or test is missing from the days it will publish', () => {
	beforeEach(() => {
		gateway.answers = [];
		gateway.messages = [];
	});
	const keepLifts = liftsAhead(coachWeek2, from);

	it('the real Terra answer with the press on 12-08, from 12-10: retried, the retry names shoulder_press, and the kept answer resolves on attempt 2 (rules out counting a lift on a day before from, which the tick discards)', async () => {
		gateway.answers = [terraPressMoved, terraKept];
		const run = await coach(revise({ from, keepLifts }), docs, calendar, 'test/model');
		expect(run.attempts).toBe(2);
		expect(liftDays(run.sessions, 'shoulder_press')).toEqual(['2026-12-11']);
		const retry = between(gateway.messages[1]!, 'failed validation', 'Return the corrected week');
		expect(retry).toContain('shoulder_press');
		expect(retry).not.toContain('deadlift');
	});

	it('the real Terra answer keeping both on 12-11: accepted first time (rules out a check that rejects a lift moved later in the week)', async () => {
		gateway.answers = [terraKept];
		const run = await coach(revise({ from, keepLifts }), docs, calendar, 'test/model');
		expect(run.attempts).toBe(1);
	});

	it('the press moved before from twice: rejects after exactly two calls (rules out publishing it, or retrying forever)', async () => {
		gateway.answers = [terraPressMoved, terraPressMoved, terraKept];
		await expect(coach(revise({ from, keepLifts }), docs, calendar, 'test/model')).rejects.toThrow();
		expect(gateway.messages).toHaveLength(2);
	});

	it('the same answer without from (the CLI): accepted first time, as before (rules out filtering by a date the request did not give)', async () => {
		gateway.answers = [terraPressMoved];
		const run = await coach(revise({ keepLifts }), docs, calendar, 'test/model');
		expect(run.attempts).toBe(1);
	});

	it('a change from 12-08, with the press on exactly 12-08: accepted first time (rules out an exclusive from in validation)', async () => {
		gateway.answers = [terraPressMoved];
		const run = await coach(revise({ from: '2026-12-08', keepLifts: ['shoulder_press', 'deadlift'] }), docs, calendar, 'test/model');
		expect(run.attempts).toBe(1);
	});

	it('a planned test moved onto a day before from: retried, naming the test (rules out counting a test the tick will discard)', async () => {
		const tests = plannedTests(planWeek2, from);
		expect(tests.flatMap((t) => t.ids)).toEqual(['max-ring-dips', 'max-l-sit']);
		const ids = ['max-ring-dips', 'max-l-sit'];
		// why: both answers do the tests where dip bars are, so only the day is at fault: the globo gym on 12-09 (the calendar allows it), home on 12-11
		const withTests = (sessions: PlanSession[], date: string) => sessions.map((s): PlanSession => (s.date === date ? { ...s, location: s.location === 'outdoor' ? 'globo' : s.location, tests: ids, blocks: [...s.blocks, ...ids.map((id) => testBlock(plannedTestWork('e2e/fixtures/plan'), id))] } : s));
		// why: the press-moved answer has a 12-09 day to misplace the tests on; no lifts are demanded here, so only the tests decide
		const early = withTests(terraPressMoved, '2026-12-09');
		const kept = withTests(terraPressMoved, '2026-12-11');
		expect(early.some((s) => s.date === '2026-12-09')).toBe(true);
		expect(testProblems(tests, early)).toEqual([]);
		expect(validationProblems(early, calendar)).toEqual([]);
		expect(validationProblems(kept, calendar)).toEqual([]);
		gateway.answers = [early, kept];
		const run = await coach(revise({ from, tests }), docs, calendar, 'test/model');
		expect(run.attempts).toBe(2);
		expect(between(gateway.messages[1]!, 'failed validation', 'Return the corrected week')).toContain('max-ring-dips');
	});
});
