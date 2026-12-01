import type { Block, PlanSession } from '#lib/domain/plan.ts';

const meanings: [RegExp, string][] = [
	[/\bPR set\b(?! \()/, 'PR set (last set for extra reps up to a target)'],
	[/\bJoker\b(?! \()/, 'Joker (one extra heavier single)']
];

export function withNamesExplained(session: PlanSession): PlanSession {
	const open = new Map(meanings);
	const explain = (text: string) => {
		let out = text;
		for (const [pattern, meaning] of open) {
			if (!pattern.test(out)) continue;
			out = out.replace(pattern, meaning);
			open.delete(pattern);
		}
		return out;
	};
	const block = (b: Block): Block => ({
		...b,
		prescriptions: b.prescriptions.map((p) => (p.kind === 'freeText' ? { ...p, text: explain(p.text) } : p)),
		...(b.detail ? { detail: b.detail.map((d) => ({ ...d, text: explain(d.text) })) } : {})
	});
	const blocks = session.blocks.map(block);
	const why = explain(session.why);
	return { ...session, blocks, why: why.length <= 280 ? why : session.why };
}
