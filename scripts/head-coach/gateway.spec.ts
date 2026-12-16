import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outputSchema } from './context.ts';

// why: no network. The `ai` module is replaced by a scripted stream; each call's options are recorded so the tests read what would have been sent.
type Script = { text?: string; error?: unknown; viaOnError?: boolean; generationId?: string };
const ai = vi.hoisted(() => ({
	script: [] as Script[],
	calls: [] as Record<string, unknown>[],
	generateText: vi.fn(() => {
		throw new Error('generateText is not streamed');
	}),
	getGenerationInfo: vi.fn(async () => ({ totalCost: 0.25 }))
}));

vi.mock('ai', () => {
	const gateway = Object.assign((id: string) => ({ gatewayModel: id }), { getGenerationInfo: ai.getGenerationInfo });
	return {
		gateway,
		generateText: ai.generateText,
		jsonSchema: (schema: unknown) => ({ jsonSchema: schema }),
		Output: { object: ({ schema }: { schema: unknown }) => ({ mode: 'object', schema }), json: () => ({ mode: 'json' }) },
		streamText: (options: Record<string, unknown> & { onError?: (e: { error: unknown }) => void }) => {
			ai.calls.push(options);
			const step = ai.script.shift() ?? { text: '{}' };
			const metadata = step.generationId ? { gateway: { generationId: step.generationId } } : undefined;
			if (step.error !== undefined) {
				if (step.viaOnError !== false) options.onError?.({ error: step.error });
				const rejected = Promise.reject(step.error);
				rejected.catch(() => undefined);
				return { text: rejected, finishReason: Promise.resolve('error'), providerMetadata: Promise.resolve(metadata) };
			}
			return { text: Promise.resolve(step.text ?? ''), finishReason: Promise.resolve('stop'), providerMetadata: Promise.resolve(metadata) };
		}
	};
});

const { anyOfOnly, parseJson, runGateway, schemaRefused } = await import('./gateway.ts');

const realSchema = () => outputSchema(JSON.parse(readFileSync('schemas/plan-week.json', 'utf8')) as Record<string, unknown>);
const keys = (value: unknown): string[] =>
	Array.isArray(value) ? value.flatMap(keys) : value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => [k, ...keys(v)]) : [];

// why: generationCost waits for the gateway's cost record on real timers; fake timers let the cost path run without waiting
async function settle<T>(promise: Promise<T>): Promise<{ value?: T; error?: Error & { costUsd?: number; modelFault?: boolean } }> {
	const out = promise.then(
		(value) => ({ value }),
		(error: unknown) => ({ error: error as Error & { costUsd?: number; modelFault?: boolean } })
	);
	await vi.runAllTimersAsync();
	return out;
}

beforeEach(() => {
	ai.script = [];
	ai.calls = [];
	ai.generateText.mockClear();
	ai.getGenerationInfo.mockClear();
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('claim A1: a gateway call streams', () => {
	it('runGateway answers through streamText and never generateText (rules out the non-streamed call the 300 s header timeout cut)', async () => {
		ai.script = [{ text: '{"sessions":[]}' }];
		const { value } = await settle(runGateway('m', 'sys', { type: 'object' }, 'p/m'));
		expect(value?.output).toEqual({ sessions: [] });
		expect(ai.calls).toHaveLength(1);
		expect(ai.generateText).not.toHaveBeenCalled();
	});
});

describe('claim A2: anyOfOnly rewrites every oneOf to anyOf, deeply', () => {
	it('the real coach output schema has a nested oneOf and none after anyOfOnly, with everything else unchanged (rules out a top-level-only rename, or one that drops the variants)', () => {
		const schema = realSchema();
		expect(keys(schema)).toContain('oneOf');
		const out = anyOfOnly(schema);
		expect(keys(out)).not.toContain('oneOf');
		expect(out).toEqual(JSON.parse(JSON.stringify(schema).replaceAll('"oneOf":', '"anyOf":')));
	});

	it('rewrites oneOf inside arrays of schemas and inside a oneOf, and leaves a string value "oneOf" and an existing anyOf alone (rules out a walk that skips arrays or renames values)', () => {
		const schema = { items: [{ oneOf: [{ oneOf: [{ const: 'oneOf' }] }] }], anyOf: [{ type: 'null' }], enum: ['oneOf'] };
		expect(anyOfOnly(schema)).toEqual({ items: [{ anyOf: [{ anyOf: [{ const: 'oneOf' }] }] }], anyOf: [{ type: 'null' }], enum: ['oneOf'] });
	});

	it('does not mutate the schema it is given (rules out an in-place rewrite that changes the caller\'s schema)', () => {
		const schema = { properties: { a: { oneOf: [{ type: 'string' }] } } };
		anyOfOnly(schema);
		expect(schema).toEqual({ properties: { a: { oneOf: [{ type: 'string' }] } } });
	});

	it('the schema runGateway sends has no oneOf (rules out rewriting a copy and sending the original)', async () => {
		ai.script = [{ text: '{}' }];
		await settle(runGateway('m', 'sys', realSchema(), 'p/m'));
		const output = ai.calls[0]?.output as { mode: string; schema: { jsonSchema: unknown } };
		expect(output.mode).toBe('object');
		expect(keys(output.schema.jsonSchema)).toContain('anyOf');
		expect(keys(output.schema.jsonSchema)).not.toContain('oneOf');
	});
});

describe('claim A3: a refused schema is retried once in plain JSON mode with the schema in the system prompt', () => {
	const refusal = new Error("Invalid schema for response_format 'week': 'oneOf' is not permitted");

	for (const viaOnError of [true, false]) {
		it(`a schema refusal (${viaOnError ? 'reported through onError' : 'only as a rejected stream'}) makes exactly one more call, in JSON mode, whose system prompt carries the anyOf schema, and its answer is returned (rules out no fallback, or a fallback that still sends the schema as a constraint)`, async () => {
			ai.script = [{ error: refusal, viaOnError }, { text: '{"sessions":[1]}' }];
			const schema = realSchema();
			const { value, error } = await settle(runGateway('msg', 'SYSTEM', schema, 'p/m'));
			expect(error).toBeUndefined();
			expect(value?.output).toEqual({ sessions: [1] });
			expect(ai.calls).toHaveLength(2);
			expect(ai.calls[0]?.system).toBe('SYSTEM');
			expect((ai.calls[1]?.output as { mode: string }).mode).toBe('json');
			const system = String(ai.calls[1]?.system);
			expect(system.startsWith('SYSTEM')).toBe(true);
			expect(system).toContain(JSON.stringify(anyOfOnly(schema)));
			expect(ai.calls[1]?.prompt).toBe('msg');
		});
	}

	it('a second schema refusal throws after two calls (rules out an endless fallback loop)', async () => {
		ai.script = [{ error: refusal }, { error: refusal }, { text: '{}' }];
		const { error } = await settle(runGateway('m', 'sys', { type: 'object' }, 'p/m'));
		expect(error).toBeInstanceOf(Error);
		expect(ai.calls).toHaveLength(2);
	});

	it('an error that does not mention a schema is thrown at once, not a model fault (rules out falling back, or retrying, on every provider error)', async () => {
		ai.script = [{ error: new Error('429 rate limited') }, { text: '{}' }];
		const { error } = await settle(runGateway('m', 'sys', { type: 'object' }, 'p/m'));
		expect(ai.calls).toHaveLength(1);
		expect(error?.message).toContain('429 rate limited');
		expect(error?.modelFault).not.toBe(true);
	});

	it('schemaRefused is true for an error that mentions schema in any case, and false otherwise', () => {
		expect(schemaRefused(new Error('Invalid Schema: too many states'))).toBe(true);
		expect(schemaRefused('response_format schema rejected')).toBe(true);
		expect(schemaRefused(new Error('socket hang up'))).toBe(false);
	});
});

describe('claim A4: parseJson takes bare JSON or a fenced json block', () => {
	it('parses bare JSON with surrounding whitespace', () => {
		expect(parseJson('  {"a":1}\n')).toEqual({ a: 1 });
	});

	it('parses a ```json fenced block with prose around it (rules out JSON.parse of the whole text)', () => {
		expect(parseJson('Here is the week:\n```json\n{"sessions":[{"x":"y"}]}\n```\nGood luck.')).toEqual({ sessions: [{ x: 'y' }] });
	});

	it('parses a bare ``` fence with no language tag (rules out matching only ```json)', () => {
		expect(parseJson('```\n[1,2]\n```')).toEqual([1, 2]);
	});

	it('throws on text that is not JSON (rules out returning the raw string)', () => {
		expect(() => parseJson('I could not write the week.')).toThrow();
	});
});

describe('claim A5: text that is not JSON is a model fault, with its cost', () => {
	it('unparseable text throws an error flagged modelFault carrying the generation cost (rules out a plain error the coach would not retry, or a zero cost)', async () => {
		ai.script = [{ text: 'Sorry, here is a plan: Monday squat.', generationId: 'gen-2' }];
		const { error } = await settle(runGateway('m', 'sys', { type: 'object' }, 'p/m'));
		expect(error).toBeInstanceOf(Error);
		expect(error?.modelFault).toBe(true);
		expect(error?.costUsd).toBe(0.25);
		expect(ai.getGenerationInfo).toHaveBeenCalledWith({ id: 'gen-2' });
	});

	it('a fenced JSON answer from the model is returned parsed, with its cost (rules out runGateway not using parseJson)', async () => {
		ai.script = [{ text: '```json\n{"sessions":[]}\n```', generationId: 'gen-3' }];
		const { value } = await settle(runGateway('m', 'sys', { type: 'object' }, 'p/m'));
		expect(value?.output).toEqual({ sessions: [] });
		expect(value?.costUsd).toBe(0.25);
		expect(value?.generationId).toBe('gen-3');
	});
});
