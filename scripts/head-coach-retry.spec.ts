import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocationCalendar } from '#lib/domain/locations.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { withTimedHolds } from './fixtures/timed-holds.ts';

// why: no model calls. runGateway is replaced by a script of answers and throws; coach() is exercised as production calls it, with a provider/model id.
type Step = { output: unknown; costUsd: number; seconds: number } | { throw: Error & { costUsd?: number; modelFault?: boolean } };
const gw = vi.hoisted(() => ({ script: [] as Step[], messages: [] as string[] }));
vi.mock('./head-coach/gateway.ts', async (importOriginal) => {
	const real = await importOriginal<typeof import('./head-coach/gateway.ts')>();
	return {
		...real,
		runGateway: vi.fn(async (message: string) => {
			gw.messages.push(message);
			const step = gw.script.shift();
			if (!step) throw new Error('test script ran out: more model calls than the test allowed');
			if ('throw' in step) throw step.throw;
			return { ...step, generationId: undefined };
		})
	};
});

const { coach, weekDays } = await import('./head-coach.ts');
const { weekMonday } = await import('./head-coach/context.ts');

// why: a frozen copy of the live head-coach week 2 and its calendar, so a valid answer is real coach output. Re-prescribed for timed holds: its plank and L-sit are written as holdSets, the only change it needs to pass validation today
const validWeek = (): PlanSession[] => withTimedHolds(PlanWeek.parse(JSON.parse(readFileSync('scripts/fixtures/coach-retry/week-02.json', 'utf8'))));
const calendar = LocationCalendar.parse(JSON.parse(readFileSync('scripts/fixtures/coach-retry/locations.json', 'utf8')));
const monday = weekMonday('2026-11-30', 2);
const request = { mode: 'write' as const, week: 2, monday, days: weekDays(monday, calendar), prior: [], tests: [] };
const docs = { athlete: 'athlete', current: 'current', profiles: {} };
const model = 'provider/model';

const fault = (message: string, costUsd: number) => Object.assign(new Error(message), { costUsd, modelFault: true });
const providerError = (message: string, costUsd: number) => Object.assign(new Error(message), { costUsd });
const answer = (sessions: unknown, costUsd: number, seconds: number): Step => ({ output: { sessions }, costUsd, seconds });

type Spent = Error & { costUsd?: number; seconds?: number; attempts?: number };
const caught = async (run: Promise<unknown>): Promise<Spent> => {
	try {
		await run;
	} catch (error) {
		return error as Spent;
	}
	throw new Error('expected coach() to throw');
};

beforeEach(() => {
	gw.script = [];
	gw.messages = [];
});

describe('claim A6: an unparseable answer (modelFault) is a failed attempt the coach retries', () => {
	it('the fixture week is accepted on the first call (base: rules out a validator that rejects the answer the retry tests rely on)', async () => {
		gw.script = [answer(validWeek(), 0.5, 10)];
		const run = await coach(request, docs, calendar, model);
		expect(run.attempts).toBe(1);
		expect(run.sessions.length).toBeGreaterThan(0);
	});

	it('a model fault then a valid week returns the week on attempt 2, with both calls\' cost, and the retry message names the failure (rules out rethrowing a model fault, or dropping its cost)', async () => {
		gw.script = [{ throw: fault('your answer was not parseable JSON (finish: length, 9000 chars)', 0.3) }, answer(validWeek(), 0.5, 10)];
		const run = await coach(request, docs, calendar, model);
		expect(run.attempts).toBe(2);
		expect(run.costUsd).toBeCloseTo(0.8);
		expect(gw.messages).toHaveLength(2);
		expect(gw.messages[1]?.startsWith(gw.messages[0] ?? '')).toBe(true);
		expect(gw.messages[1]?.slice(gw.messages[0]?.length)).toContain('not parseable JSON');
	});

	it('two model faults make exactly two calls and throw with both costs and attempts 2 (rules out a third call, or an uncapped retry)', async () => {
		gw.script = [{ throw: fault('not JSON', 0.3) }, { throw: fault('not JSON', 0.2) }, answer(validWeek(), 0.5, 10)];
		const error = await caught(coach(request, docs, calendar, model));
		expect(gw.messages).toHaveLength(2);
		expect(error.costUsd).toBeCloseTo(0.5);
		expect(error.attempts).toBe(2);
	});

	it('a week that fails validation then a model fault stays within two calls in total (rules out a separate budget for each kind of failure)', async () => {
		gw.script = [answer([], 0.1, 4), { throw: fault('not JSON', 0.2) }, answer(validWeek(), 0.5, 10)];
		const error = await caught(coach(request, docs, calendar, model));
		expect(gw.messages).toHaveLength(2);
		expect(error.costUsd).toBeCloseTo(0.3);
		expect(error.attempts).toBe(2);
	});
});

describe('claim A7: any other error is rethrown at once, carrying the cost so far', () => {
	it('a provider error on the first call is rethrown after one call, as the same error, with its cost, seconds 0 and attempts 0 (rules out retrying a provider error, or losing its cost)', async () => {
		const thrown = providerError('gateway: 503 overloaded (finish: error)', 0.07);
		gw.script = [{ throw: thrown }, answer(validWeek(), 0.5, 10)];
		const error = await caught(coach(request, docs, calendar, model));
		expect(gw.messages).toHaveLength(1);
		expect(error).toBe(thrown);
		expect(error.message).toContain('503 overloaded');
		expect(error.costUsd).toBeCloseTo(0.07);
		expect(error.seconds).toBe(0);
		expect(error.attempts).toBe(0);
	});

	it('a provider error after an invalid first week carries the first call\'s cost and seconds and attempts 1 (rules out reporting only the last call, or attempts as the attempt number)', async () => {
		gw.script = [answer([], 0.1, 4), { throw: providerError('socket hang up', 0.05) }];
		const error = await caught(coach(request, docs, calendar, model));
		expect(gw.messages).toHaveLength(2);
		expect(error.message).toContain('socket hang up');
		expect(error.costUsd).toBeCloseTo(0.15);
		expect(error.seconds).toBe(4);
		expect(error.attempts).toBe(1);
	});

	it('a provider error after a model fault carries both costs and attempts 1 (rules out the fault\'s cost being dropped once a later call throws)', async () => {
		gw.script = [{ throw: fault('not JSON', 0.3) }, { throw: providerError('socket hang up', 0.05) }];
		const error = await caught(coach(request, docs, calendar, model));
		expect(error.message).toContain('socket hang up');
		expect(error.costUsd).toBeCloseTo(0.35);
		expect(error.attempts).toBe(1);
	});

	it('a provider error with no cost recorded still rethrows with the cost so far (rules out NaN from a missing cost)', async () => {
		gw.script = [answer([], 0.1, 4), { throw: new Error('ECONNRESET') }];
		const error = await caught(coach(request, docs, calendar, model));
		expect(error.costUsd).toBeCloseTo(0.1);
	});
});
