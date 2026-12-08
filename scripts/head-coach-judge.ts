import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { readDocs, readWeek, runClaude } from './head-coach.ts';

export const dimensions = ['fidelity', 'challenge', 'purpose', 'coherence', 'voice'] as const;

const Score = z.strictObject({ score: z.int().min(1).max(5), reason: z.string().min(1) });
export const Verdict = z.strictObject(Object.fromEntries(dimensions.map((d) => [d, Score])) as Record<(typeof dimensions)[number], typeof Score>);
export type Verdict = z.infer<typeof Verdict>;

export const verdictSchema = {
	type: 'object',
	properties: Object.fromEntries(
		dimensions.map((d) => [
			d,
			{
				type: 'object',
				properties: { score: { type: 'integer', minimum: 1, maximum: 5 }, reason: { type: 'string' } },
				required: ['score', 'reason'],
				additionalProperties: false
			}
		])
	),
	required: [...dimensions],
	additionalProperties: false
};

export const total = (verdict: Verdict) => dimensions.reduce((sum, d) => sum + verdict[d].score, 0);

if (import.meta.main) {
	const { values, positionals } = parseArgs({ allowPositionals: true, options: { model: { type: 'string', default: 'sonnet' } } });
	const docs = readDocs('.');
	const context = [
		`<athlete>\n${docs.athlete}\n</athlete>`,
		`<current_state>\n${docs.current}\n</current_state>`,
		...Object.entries(docs.profiles).map(([name, text]) => `<profile name="${name}">\n${text}\n</profile>`)
	].join('\n\n');
	const system = readFileSync('prompts/coach-judge.md', 'utf8');
	for (const file of positionals) {
		const week = file.endsWith('.md') ? readFileSync(file, 'utf8') : JSON.stringify(readWeek(file));
		const result = runClaude(`${context}\n\n<week>\n${week}\n</week>`, { text: system }, verdictSchema, values.model);
		const verdict = Verdict.parse(result.output);
		console.log(JSON.stringify({ file, total: total(verdict), costUsd: result.costUsd, verdict }, null, 2));
	}
}
