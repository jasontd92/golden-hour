import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// why: no network and no paid call; `ai` is a scripted stream that records each call's options, and each step can report the tier the provider served, as the gateway's provider metadata does
type Step = { text?: string; error?: unknown; tier?: { openai?: string; gateway?: string } };
const ai = vi.hoisted(() => ({ script: [] as Step[], calls: [] as Record<string, unknown>[] }));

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
			const step = ai.script.shift() ?? { text: '{}' };
			const metadata = step.tier ? { ...(step.tier.openai ? { openai: { serviceTier: step.tier.openai } } : {}), ...(step.tier.gateway ? { gateway: { serviceTier: step.tier.gateway } } : {}) } : undefined;
			if (step.error !== undefined) {
				options.onError?.({ error: step.error });
				const rejected = Promise.reject(step.error);
				rejected.catch(() => undefined);
				return { text: rejected, finishReason: Promise.resolve('error'), providerMetadata: Promise.resolve(metadata) };
			}
			return { text: Promise.resolve(step.text ?? ''), finishReason: Promise.resolve('stop'), providerMetadata: Promise.resolve(metadata) };
		}
	};
});

const { flexFor, flexRefused, runGateway } = await import('./gateway.ts');

const openai = 'openai/gpt-6.1-terra';
type Options = { providerOptions?: { openai?: { serviceTier?: string }; gateway?: { only?: string[]; order?: string[] } } };
const tierSent = (call: Record<string, unknown> | undefined) => (call as Options | undefined)?.providerOptions?.openai?.serviceTier;
const apiError = (message: string, statusCode?: number) => Object.assign(new Error(message), statusCode ? { statusCode } : {});

beforeEach(() => {
	ai.script = [];
	ai.calls = [];
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

async function settle<T>(promise: Promise<T>): Promise<{ value?: T; error?: Error }> {
	const out = promise.then(
		(value) => ({ value }),
		(error: unknown) => ({ error: error as Error })
	);
	await vi.runAllTimersAsync();
	return out;
}

describe('claim F1: flex is asked for only when chosen, and only of OpenAI models', () => {
	it('flexFor is true for an OpenAI model with serviceTier flex, and false without the option or for another provider (rules out flex on models that do not offer it, or flex by default)', () => {
		expect(flexFor(openai, { serviceTier: 'flex' })).toBe(true);
		expect(flexFor(openai)).toBe(false);
		expect(flexFor(openai, {})).toBe(false);
		expect(flexFor('anthropic/claude-opus-5.5', { serviceTier: 'flex' })).toBe(false);
		expect(flexFor('google/gemini-3.8-flash', { serviceTier: 'flex' })).toBe(false);
		expect(flexFor('opus', { serviceTier: 'flex' })).toBe(false);
	});

	it('a flex call sends serviceTier flex to OpenAI and routes only to OpenAI (rules out the gateway serving it from Azure or Bedrock at the full price)', async () => {
		ai.script = [{ text: '{"sessions":[]}', tier: { openai: 'flex' } }];
		await settle(runGateway('m', 'sys', { type: 'object' }, openai, false, { serviceTier: 'flex' }));
		expect(ai.calls).toHaveLength(1);
		expect(tierSent(ai.calls[0])).toBe('flex');
		const routing = (ai.calls[0] as Options).providerOptions?.gateway;
		expect(routing?.only ?? routing?.order?.slice(0, 1)).toEqual(['openai']);
	});

	it('without the option (as evals call it) no tier is sent (rules out evals silently moving to flex, which would change their costs)', async () => {
		ai.script = [{ text: '{}' }];
		await settle(runGateway('m', 'sys', { type: 'object' }, openai));
		expect(tierSent(ai.calls[0])).toBeUndefined();
	});

	it('flex chosen for a non-OpenAI model sends no tier (rules out passing an OpenAI option to another provider)', async () => {
		ai.script = [{ text: '{}' }];
		await settle(runGateway('m', 'sys', { type: 'object' }, 'anthropic/claude-opus-5.5', false, { serviceTier: 'flex' }));
		expect(tierSent(ai.calls[0])).toBeUndefined();
	});
});

describe('claim F2: a flex call refused for capacity is answered on the standard tier', () => {
	const refusals: [string, Error][] = [
		['429 resource unavailable', apiError('Resource unavailable: flex processing is temporarily unavailable', 429)],
		['a bare 429 status', apiError('Too Many Requests', 429)],
		['no provider left when OpenAI is out', apiError('No providers available for model openai/gpt-6.1-terra')]
	];
	for (const [name, error] of refusals) {
		it(`${name}: exactly one more call, without flex, whose answer is returned (rules out failing the tick, or retrying flex)`, async () => {
			ai.script = [{ error }, { text: '{"sessions":[1]}', tier: { openai: 'default' } }];
			const { value, error: thrown } = await settle(runGateway('msg', 'SYS', { type: 'object' }, openai, false, { serviceTier: 'flex' }));
			expect(thrown).toBeUndefined();
			expect(value?.output).toEqual({ sessions: [1] });
			expect(ai.calls).toHaveLength(2);
			expect(tierSent(ai.calls[0])).toBe('flex');
			expect(tierSent(ai.calls[1])).toBeUndefined();
			expect(ai.calls[1]?.prompt).toBe('msg');
		});
	}

	it('flexRefused recognises a capacity refusal and not an auth or validation error', () => {
		for (const [, error] of refusals) expect(flexRefused(error)).toBe(true);
		expect(flexRefused(apiError('Invalid API key', 401))).toBe(false);
		expect(flexRefused(apiError('Bad request: max_output_tokens too large', 400))).toBe(false);
	});

	it('an error that is not a capacity refusal is thrown after one call (rules out a fallback that doubles every failed call)', async () => {
		ai.script = [{ error: apiError('Invalid API key', 401) }, { text: '{}' }];
		const { error } = await settle(runGateway('m', 'sys', { type: 'object' }, openai, false, { serviceTier: 'flex' }));
		expect(error?.message).toContain('Invalid API key');
		expect(ai.calls).toHaveLength(1);
	});

	it('a standard-tier refusal after the fallback is thrown, two calls in all (rules out an endless fallback loop)', async () => {
		const busy = apiError('Resource unavailable', 429);
		ai.script = [{ error: busy }, { error: busy }, { text: '{}' }];
		const { error } = await settle(runGateway('m', 'sys', { type: 'object' }, openai, false, { serviceTier: 'flex' }));
		expect(error).toBeInstanceOf(Error);
		expect(ai.calls).toHaveLength(2);
	});
});

describe('claim F3: the tier recorded is the tier the provider reported', () => {
	it('reported flex is returned as flex', async () => {
		ai.script = [{ text: '{}', tier: { openai: 'flex' } }];
		const { value } = await settle(runGateway('m', 'sys', { type: 'object' }, openai, false, { serviceTier: 'flex' }));
		expect(value?.serviceTier).toBe('flex');
	});

	it('flex asked for but default reported is returned as default (rules out recording the tier requested rather than served)', async () => {
		ai.script = [{ text: '{}', tier: { openai: 'default' } }];
		const { value } = await settle(runGateway('m', 'sys', { type: 'object' }, openai, false, { serviceTier: 'flex' }));
		expect(value?.serviceTier).toBe('default');
	});

	it('nothing reported records no tier (rules out inventing one)', async () => {
		ai.script = [{ text: '{}' }];
		const { value } = await settle(runGateway('m', 'sys', { type: 'object' }, openai, false, { serviceTier: 'flex' }));
		expect(value?.serviceTier).toBeUndefined();
	});
});
