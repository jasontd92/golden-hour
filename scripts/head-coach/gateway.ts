import { gateway, generateText, jsonSchema, Output } from 'ai';

export interface GatewayResult {
	output: unknown;
	costUsd: number;
	seconds: number;
	generationId: string | undefined;
}

// why: a gateway model id is provider/model ("anthropic/claude-opus-5.5"); a bare alias ("opus") stays on the local claude CLI, which costs nothing on the athlete's plan
export const viaGateway = (model: string) => model.includes('/');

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

export async function runGateway(message: string, system: string, schema: object, model: string): Promise<GatewayResult> {
	const started = Date.now();
	const result = await generateText({
		model: gateway(model),
		system,
		prompt: message,
		output: Output.object({ schema: jsonSchema(schema as Parameters<typeof jsonSchema>[0]) }),
		maxRetries: 2
	});
	const generationId = result.providerMetadata?.gateway?.generationId as string | undefined;
	return { output: result.output, costUsd: await generationCost(generationId), seconds: (Date.now() - started) / 1000, generationId };
}
