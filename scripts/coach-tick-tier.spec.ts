import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import { planSessions } from '#lib/domain/schedule.ts';

// why: act runs for real (record, request, coach, validation, write, restore) in a sandbox copy of the repo's data; only `ai` is scripted, so no paid call is made and each call's options are recorded; the answer is a valid week 4 a real model wrote (gpt-6.1-terra, eval round2b) and the records are the athlete's, pulled 2026-12-17
type Step = { error?: unknown; tier?: string };
const ai = vi.hoisted(() => ({ script: [] as Step[], calls: [] as Record<string, unknown>[], answer: '' }));

vi.mock('ai', () => {
	const gateway = Object.assign((id: string) => ({ gatewayModel: id }), { getGenerationInfo: async () => ({ totalCost: 0 }) });
	return {
		gateway,
		generateText: () => {
			throw new Error('generateText is not streamed');
		},
		jsonSchema: (schema: unknown) => ({ jsonSchema: schema }),
		Output: { object: ({ schema }: { schema: unknown }) => ({ mode: 'object', schema }), json: () => ({ mode: 'json' }) },
		streamText: (options: Record<string, unknown> & { onError?: (e: { error: unknown }) => void }) => {
			ai.calls.push(options);
			const step = ai.script.shift() ?? {};
			const metadata = step.tier ? { openai: { serviceTier: step.tier } } : undefined;
			if (step.error !== undefined) {
				options.onError?.({ error: step.error });
				const rejected = Promise.reject(step.error);
				rejected.catch(() => undefined);
				return { text: rejected, finishReason: Promise.resolve('error'), providerMetadata: Promise.resolve(metadata) };
			}
			return { text: Promise.resolve(ai.answer), finishReason: Promise.resolve('stop'), providerMetadata: Promise.resolve(metadata) };
		}
	};
});

const repo = process.cwd();
const fixtureFile = (name: string) => path.join(repo, 'scripts/fixtures/coach-tick', name);
const records: AnyRecord[] = (JSON.parse(readFileSync(fixtureFile('records-2026-12-17.json'), 'utf8')) as object[]).map((r) => ({ ...r, deviceId: 'fixture' }) as AnyRecord);
const fixtureWeek = (name: string) => PlanWeek.parse(JSON.parse(readFileSync(fixtureFile(name), 'utf8')));
const plan = planSessions([fixtureWeek('plan-week-01.json'), fixtureWeek('coach-week-02.json'), fixtureWeek('plan-week-03.json'), fixtureWeek('plan-week-04.json')]);
ai.answer = JSON.stringify({ sessions: JSON.parse(readFileSync(fixtureFile('coach-week-04-eval-output.json'), 'utf8')) });

const { act, smokeDecision, tickServiceTier } = await import('./coach-tick.ts');
const { athleteRecord, recordWindow } = await import('./head-coach/record.ts');
const { weekMonday, plannedTests } = await import('./head-coach/context.ts');
const { coach, readCalendar, readDocs, readWeek, weekDays } = await import('./head-coach.ts');

const model = 'openai/gpt-6.1-terra';
const tierSent = (call: Record<string, unknown> | undefined) => (call as { providerOptions?: { openai?: { serviceTier?: string } } } | undefined)?.providerOptions?.openai?.serviceTier;
let sandbox = '';

beforeAll(() => {
	sandbox = mkdtempSync(path.join(tmpdir(), 'coach-tick-tier-'));
	for (const sub of ['head-coach', 'plan', 'prompts', 'schemas', 'team', 'profiles']) cpSync(path.join(repo, sub), path.join(sandbox, sub), { recursive: true });
	for (const name of readdirSync(path.join(sandbox, 'head-coach/weeks'))) if (name !== 'week-02.json') rmSync(path.join(sandbox, 'head-coach/weeks', name));
	process.chdir(sandbox);
});
afterAll(() => {
	process.chdir(repo);
	rmSync(sandbox, { recursive: true, force: true });
});
beforeEach(() => {
	ai.script = [];
	ai.calls = [];
});

describe('claim T1: the daily tick chooses flex', () => {
	it('by default the tick asks for flex, and COACH_SERVICE_TIER=standard turns it off (rules out a tick on the full-price tier, or one that cannot be switched back)', () => {
		expect(tickServiceTier({})).toBe('flex');
		expect(tickServiceTier({ COACH_SERVICE_TIER: 'standard' })).toBeUndefined();
	});
});

describe('claim T2: act sends the tick\'s tier and records the tier served', () => {
	const decision = smokeDecision('2026-12-17');
	const context = (over = {}) => ({ plan, records, serviceTier: tickServiceTier({}), restore: true, ...over });

	it('a flex tick sends serviceTier flex for its OpenAI model and logs the tier the provider reported (rules out a tier chosen but never sent, or not logged)', async () => {
		ai.script = [{ tier: 'flex' }];
		const result = await act(decision, '2026-12-17', model, undefined, context());
		expect(result.outcome, result.error).toBe('applied');
		expect(ai.calls).toHaveLength(1);
		expect(tierSent(ai.calls[0])).toBe('flex');
		expect(result.serviceTier).toBe('flex');
	});

	it('when flex is asked for but the provider reports default, the decision logs default (rules out logging the tier requested)', async () => {
		ai.script = [{ tier: 'default' }];
		const result = await act(decision, '2026-12-17', model, undefined, context());
		expect(result.outcome, result.error).toBe('applied');
		expect(result.serviceTier).toBe('default');
	});

	it('a flex refusal falls back to the standard tier, the decision is still applied and logs the standard tier served (rules out a capacity refusal failing the tick)', async () => {
		ai.script = [{ error: Object.assign(new Error('Resource unavailable'), { statusCode: 429 }) }, { tier: 'default' }];
		const result = await act(decision, '2026-12-17', model, undefined, context());
		expect(result.outcome, result.error).toBe('applied');
		expect(ai.calls.map(tierSent)).toEqual(['flex', undefined]);
		expect(result.serviceTier).toBe('default');
	});

	it('the decision logs how many record days the coach was sent, and the message holds them (rules out a count with no record behind it)', async () => {
		ai.script = [{ tier: 'flex' }];
		const result = await act(decision, '2026-12-17', model, undefined, context());
		const expected = athleteRecord({ plan, records, today: '2026-12-17', ...recordWindow(weekMonday('2026-11-30', 4), 4, '2026-11-30') });
		expect(expected.length).toBeGreaterThan(10);
		expect(result.recordDays).toBe(expected.length);
		const prompt = String(ai.calls[0]?.prompt);
		expect(prompt).toContain('<athlete_record>');
		for (const day of expected) expect(prompt, day.date).toContain(`"date":"${day.date}"`);
	});

	it('with restore, as in a smoke run, the week written is removed again (rules out a smoke act that leaves week 4 to publish)', async () => {
		ai.script = [{ tier: 'flex' }];
		await act(decision, '2026-12-17', model, undefined, context());
		expect(existsSync('head-coach/weeks/week-04.json')).toBe(false);
	});
});

describe('claim T3: evals keep the standard tier', () => {
	it('coach() called as the eval calls it, with no options, sends no tier (rules out a default that moves evals onto flex and breaks cost comparison between rounds)', async () => {
		const monday = weekMonday('2026-11-30', 4);
		const calendar = readCalendar();
		const request = { week: 4, monday, days: weekDays(monday, calendar), prior: [], mode: 'write' as const, tests: plannedTests(readWeek('plan/week-04.json')) };
		ai.script = [{}];
		await coach(request, readDocs('.'), calendar, model);
		expect(ai.calls.length).toBeGreaterThan(0);
		expect(ai.calls.map(tierSent).filter(Boolean)).toEqual([]);
	});

	it('the eval runner passes no service tier and never reads the tick\'s tier (rules out an eval wired to tickServiceTier)', () => {
		const evals = readdirSync(path.join(repo, 'scripts/evals')).filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'));
		expect(evals.length).toBeGreaterThan(0);
		for (const file of evals) {
			const source = readFileSync(path.join(repo, 'scripts/evals', file), 'utf8');
			expect(source, file).not.toMatch(/serviceTier|tickServiceTier|COACH_SERVICE_TIER|'flex'/);
		}
	});
});
