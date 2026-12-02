import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { Coach } from '#lib/domain/plan.ts';
import { Fix, fixProblem } from './fixes.ts';
import { packetHash, type Shown } from './rounds.ts';

const Verdict = z.discriminatedUnion('verdict', [
	z.strictObject({ unit: z.string(), verdict: z.literal('SIGN') }),
	z.strictObject({ unit: z.string(), verdict: z.literal('FIX'), fixes: z.array(Fix).min(1) }),
	z.strictObject({ unit: z.string(), verdict: z.literal('DISPUTE'), against: Coach, line: z.string().min(1), position: z.string().min(1) })
]);
export type Verdict = z.infer<typeof Verdict>;

const Confirmed = z.strictObject({ unit: z.string(), hash: z.string() });

export const Answer = z.strictObject({
	coach: Coach,
	packet: z.string(),
	answers: z.array(Verdict),
	signRest: z.literal(true).optional(),
	confirmed: z.array(Confirmed).optional()
});
export type Answer = z.infer<typeof Answer>;

export const Ruling = z.strictObject({ unit: z.string(), fixes: z.array(Fix), reason: z.string().min(1) });
export type Ruling = z.infer<typeof Ruling>;
const Rulings = z.strictObject({ round: z.string(), rulings: z.array(Ruling) });

export interface Read<T> {
	value: T | undefined;
	problems: string[];
}

export function readJson<T>(file: string, schema: z.ZodType<T>): Read<T> {
	if (!existsSync(file)) return { value: undefined, problems: [] };
	try {
		const parsed = schema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
		if (parsed.success) return { value: parsed.data, problems: [] };
		return { value: undefined, problems: parsed.error.issues.map((i) => `${file}: ${i.path.join('.')}: ${i.message}`) };
	} catch (error) {
		return { value: undefined, problems: [`${file}: ${String(error)}`] };
	}
}

const repeated = (ids: readonly string[]) => [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];

function answerProblems(answer: Answer, coach: Coach, shown: Shown): string[] {
	const units = answer.answers.map((a) => a.unit);
	return [
		...(answer.coach === coach ? [] : [`is signed by ${answer.coach}`]),
		...(answer.packet === packetHash(shown, coach) ? [] : ['answers a different packet from the one shown (packet code does not match)']),
		...repeated(units).map((u) => `answers ${u} twice`),
		...units.filter((u) => !shown.units[u]?.coaches[coach]).map((u) => `answers ${u}, which is not in their packet`),
		...answer.answers.flatMap((a) =>
			a.verdict === 'FIX' ? a.fixes.flatMap((f) => fixProblem(shown.units[a.unit]?.text ?? '', f) ?? []).map((p) => `${a.unit}: ${p}`) : []
		),
		...answer.answers.flatMap((a) =>
			a.verdict === 'FIX'
				? repeated(a.fixes.map((f) => f.wrong)).map((w) => `${a.unit}: "${w}" is replaced twice`)
				: []
		)
	];
}

export function readAnswer(dir: string, coach: Coach, shown: Shown): Read<Answer> {
	const file = path.join(dir, 'answers', `${coach}.json`);
	const read = readJson(file, Answer);
	if (!read.value) return read;
	const problems = answerProblems(read.value, coach, shown).map((p) => `${file}: ${p}`);
	return { value: problems.length === 0 ? read.value : undefined, problems };
}

export function readRulings(dir: string, shown: Shown): Read<Ruling[]> {
	const file = path.join(dir, 'answers', 'judge.json');
	const read = readJson(file, Rulings);
	if (!read.value) return { value: [], problems: read.problems };
	const { round, rulings } = read.value;
	const problems = [
		...(round === shown.round ? [] : [`rules on round ${round}`]),
		...repeated(rulings.map((r) => r.unit)).map((u) => `rules on ${u} twice`),
		...rulings.filter((r) => !shown.units[r.unit]).map((r) => `rules on ${r.unit}, which is not in this round`),
		...rulings.flatMap((r) => r.fixes.flatMap((f) => fixProblem(shown.units[r.unit]?.text ?? '', f) ?? []).map((p) => `${r.unit}: ${p}`))
	].map((p) => `${file}: ${p}`);
	return { value: problems.length === 0 ? rulings : [], problems };
}

export function verdictOn(answer: Answer | undefined, unit: string): Verdict | undefined {
	const given = answer?.answers.find((a) => a.unit === unit);
	return given ?? (answer?.signRest ? { unit, verdict: 'SIGN' } : undefined);
}
