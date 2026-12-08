import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { runClaude } from './head-coach.ts';

export const RecallCase = z.strictObject({
	coach: z.string().min(1),
	question: z.string().min(1),
	expect: z.array(z.string().min(1)).min(1)
});
export type RecallCase = z.infer<typeof RecallCase>;

export const recallSystem =
	'You answer questions about one coaching methodology using only the profile you are given. Quote numbers exactly. If the profile does not say, answer "not in profile".';

export const missingTerms = (answer: string, expect: string[]) => expect.filter((pattern) => !new RegExp(pattern, 'i').test(answer));

const answerSchema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'], additionalProperties: false };

if (import.meta.main) {
	const { values } = parseArgs({ options: { model: { type: 'string', default: 'haiku' } } });
	const cases = z.array(RecallCase).parse(JSON.parse(readFileSync('scripts/head-coach/recall.json', 'utf8')));
	let cost = 0;
	let passed = 0;
	for (const item of cases) {
		const profile = readFileSync(`profiles/${item.coach}.md`, 'utf8');
		const result = runClaude(`<profile>\n${profile}\n</profile>\n\n${item.question}`, { text: recallSystem }, answerSchema, values.model);
		cost += result.costUsd;
		const answer = (result.output as { answer: string }).answer;
		const missing = missingTerms(answer, item.expect);
		if (missing.length === 0) passed++;
		console.log(`${missing.length === 0 ? 'PASS' : 'FAIL'}  ${item.coach}: ${item.question}`);
		if (missing.length > 0) console.log(`      missing ${missing.join(', ')}\n      answer: ${answer.replace(/\s+/g, ' ').slice(0, 300)}`);
	}
	console.log(`\n${passed}/${cases.length} passed, $${cost.toFixed(3)}`);
	if (passed < cases.length) process.exitCode = 1;
}
