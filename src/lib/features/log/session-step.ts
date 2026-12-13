import type { SessionScore } from '#lib/domain/log.ts';
import { isContingency, type PlanSession } from '#lib/domain/plan.ts';
import { formatScore, parseScore } from '#lib/domain/score.ts';

export type ScoredType = 'time' | 'rounds_reps' | 'reps';

export interface ScoredPrescription {
	blockIndex: number;
	prescriptionIndex: number;
	type: ScoredType;
}

const scoredKinds = { amrap: 'rounds_reps', forTime: 'time' } as const;

export function scoredPrescription(session: PlanSession): ScoredPrescription | undefined {
	for (const [blockIndex, block] of session.blocks.entries()) {
		for (const [prescriptionIndex, p] of block.prescriptions.entries()) {
			if (p.kind === 'amrap' || p.kind === 'forTime') return { blockIndex, prescriptionIndex, type: scoredKinds[p.kind] };
		}
	}
	return undefined;
}

export const minRpe = 1;
export const maxRpe = 10;
export const rpeScale: readonly number[] = Array.from({ length: maxRpe - minRpe + 1 }, (_, i) => minRpe + i);

export const runLines = (session: PlanSession): string[] =>
	session.blocks
		.filter((block) => block.kind === 'conditioning')
		.flatMap((block) => block.prescriptions.flatMap((p) => (p.kind === 'freeText' && !isContingency(p.text) ? [p.text] : [])));

const sixtyOrMore = (text: string) => text.split(':').slice(1).some((field) => Number(field) >= 60);
const repsOverflow = (text: string) => Number(text.split('+')[1] ?? 0) >= 1000;

export function readScore(text: string, scored: ScoredPrescription): SessionScore | undefined | 'invalid' {
	const trimmed = text.trim();
	if (!trimmed) return undefined;
	const parsed = parseScore(trimmed, scored.type);
	if (!parsed) return 'invalid';
	if (scored.type === 'time' ? sixtyOrMore(trimmed) : scored.type === 'reps' ? !Number.isInteger(parsed.value) || parsed.value < 0 : repsOverflow(trimmed)) return 'invalid';
	return { ...scored, value: parsed.value };
}

export const scoreText = (score: SessionScore) => formatScore(score.value, score.type);

export function clockDigits(text: string): string {
	const digits = text.replace(/\D/g, '').replace(/^0+/, '').slice(0, 4);
	if (!digits) return '';
	const padded = digits.padStart(3, '0');
	return `${Number(padded.slice(0, -2))}:${padded.slice(-2)}`;
}

export const scoreField: Record<ScoredType, { label: string; placeholder: string; inputmode: 'numeric' | 'tel'; hint: string }> = {
	time: { label: 'Time', placeholder: '0:00', inputmode: 'numeric', hint: 'Use m:ss' },
	rounds_reps: { label: 'Rounds + reps', placeholder: '5+12', inputmode: 'tel', hint: 'Use rounds+reps' },
	reps: { label: 'Reps at the cap', placeholder: '0', inputmode: 'numeric', hint: 'Use whole reps' }
};
