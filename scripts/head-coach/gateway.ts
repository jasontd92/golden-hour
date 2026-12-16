import { gateway, jsonSchema, Output, streamText } from 'ai';

export interface GatewayResult {
	output: unknown;
	costUsd: number;
	seconds: number;
	generationId: string | undefined;
}

// why: a gateway model id is provider/model ("anthropic/claude-opus-5.5"); a bare alias ("opus") stays on the local claude CLI, which costs nothing on the athlete's plan
export const viaGateway = (model: string) => model.includes('/');

export const maxOutputTokens = 32_000;

async function generationCost(id: string | undefined): Promise<number> {
	if (!id) return 0;
	// why: the gateway records a generation's cost several seconds after the response, so wait for it rather than log a false zero
	for (let attempt = 1; attempt <= 6; attempt++) {
		await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
		try {
			return (await gateway.getGenerationInfo({ id })).totalCost;
		} catch {
			continue;
		}
	}
	return 0;
}

// why: OpenAI's strict mode refuses oneOf; anyOf means the same here because the prescription variants are told apart by a required kind, and the coach's own validation still checks the result
export const anyOfOnly = (schema: unknown): unknown =>
	Array.isArray(schema)
		? schema.map(anyOfOnly)
		: schema && typeof schema === 'object'
			? Object.fromEntries(Object.entries(schema).map(([key, value]) => [key === 'oneOf' ? 'anyOf' : key, anyOfOnly(value)]))
			: schema;

// why: some providers refuse a schema this large (Gemini's grammar runs out of states); those get plain JSON with the schema in the prompt, and the coach's validation still decides
export const schemaRefused = (error: unknown) => /schema/i.test(error instanceof Error ? error.message : String(error));

export function parseJson(text: string): unknown {
	const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
	return JSON.parse((fenced?.[1] ?? text).trim());
}

// why: output the model wrote but that is not JSON is the model's failure, which the coach retries; a provider or network error is not
const failure = (message: string, costUsd: number, modelFault = false) => Object.assign(new Error(message), { costUsd, modelFault });

export async function runGateway(message: string, system: string, schema: object, model: string, schemaInPrompt = false): Promise<GatewayResult> {
	const started = Date.now();
	const sent = anyOfOnly(schema) as Parameters<typeof jsonSchema>[0];
	let streamError: unknown;
	// why: a streamed response sends headers at once, so a model that takes minutes to write a week is never cut off by the client's 300 s header timeout; latency costs nothing here
	const result = streamText({
		model: gateway(model),
		system: schemaInPrompt ? `${system}\n\nAnswer with one JSON object matching this JSON schema, and nothing else:\n${JSON.stringify(sent)}` : system,
		prompt: message,
		output: schemaInPrompt ? Output.json() : Output.object({ schema: jsonSchema(sent) }),
		maxOutputTokens,
		maxRetries: 2,
		onError: ({ error }) => {
			streamError = error;
		}
	});
	const [text, finishReason, providerMetadata] = await Promise.all([result.text, result.finishReason, result.providerMetadata]).catch((error: unknown) => {
		streamError ??= error;
		return ['', 'error', undefined] as const;
	});
	const generationId = providerMetadata?.gateway?.generationId as string | undefined;
	if (streamError !== undefined) {
		if (!schemaInPrompt && schemaRefused(streamError)) return runGateway(message, system, schema, model, true);
		throw failure(`gateway: ${streamError instanceof Error ? streamError.message : String(streamError)} (finish: ${finishReason})`, await generationCost(generationId));
	}
	let output: unknown;
	try {
		output = parseJson(text);
	} catch {
		throw failure(`your answer was not parseable JSON (finish: ${finishReason}, ${text.length} chars)`, await generationCost(generationId), true);
	}
	return { output, costUsd: await generationCost(generationId), seconds: (Date.now() - started) / 1000, generationId };
}
