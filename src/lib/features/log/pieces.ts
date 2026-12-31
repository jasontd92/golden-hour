import { z } from 'zod';
import { isTimed, type TimedPrescription } from '#lib/domain/interval-timer.ts';
import { isRoutine, type Block, type PlanSession } from '#lib/domain/plan.ts';
import { schemeHeader } from '#lib/ui/workout-text.ts';
import type { LogStep } from './steps.ts';

// why: the plan is more than its sets; the guide also stops at each block that sets up the next work, and at each piece done on a clock
interface PieceAt {
	blockIndex: number;
	// why: the set step this piece comes before in the plan; steps.length when it follows the last set
	before: number;
	name: string;
	minutes: number;
}

export interface SetupPiece extends PieceAt {
	kind: 'setup';
	lines: string[];
}

export interface TimedPiece extends PieceAt {
	kind: 'timed';
	prescriptionIndex: number;
	prescription: TimedPrescription;
	notes?: string;
}

export type Piece = SetupPiece | TimedPiece;

const isSetup = (block: Block) => (block.kind === 'skill' || block.kind === 'strength') && block.prescriptions.every((p) => p.kind === 'freeText');

export function sessionPieces(session: PlanSession, steps: readonly LogStep[], past = false): Piece[] {
	const pieces = session.blocks.flatMap((block, blockIndex): Piece[] => {
		const at = (prescriptionIndex: number) => {
			const index = steps.findIndex((s) => s.blockIndex > blockIndex || (s.blockIndex === blockIndex && s.prescriptionIndex > prescriptionIndex));
			return { blockIndex, name: block.name, minutes: block.minutes, before: index === -1 ? steps.length : index };
		};
		if (isRoutine(block)) return [];
		if (isSetup(block)) return [{ ...at(0), kind: 'setup', lines: block.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : [])) }];
		return block.prescriptions.flatMap((prescription, prescriptionIndex) =>
			isTimed(prescription) ? [{ ...at(prescriptionIndex), kind: 'timed', prescriptionIndex, prescription, ...(block.notes === undefined ? {} : { notes: block.notes }) }] : []
		);
	});
	// why: a past day only fixes the record, so it is never walked through a setup or a steady effort that is long over
	const live = past ? pieces.filter((piece) => piece.kind === 'timed' && piece.prescription.kind !== 'steady') : pieces;
	const lastTimed = live.findLastIndex((piece) => piece.kind === 'timed');
	// why: a setup with no work after it (putting the bar away before the cool-down) sets nothing up
	return live.filter((piece, i) => piece.kind === 'timed' || i < lastTimed || piece.before < steps.length);
}

export function pieceLabel(piece: Piece): string {
	const amount = piece.kind === 'setup' ? `${piece.minutes} min` : piece.prescription.kind === 'steady' ? `${piece.prescription.minutes} min` : schemeHeader(piece.prescription);
	return amount === undefined || piece.name.includes(amount) ? piece.name : `${piece.name} · ${amount}`;
}

export const pieceKey = (sessionDate: string, piece: TimedPiece) => `${sessionDate}:${piece.blockIndex}:${piece.prescriptionIndex}`;

const piecesKey = 'golden-hour.pieces';

const Draft = z.strictObject({
	score: z.string(),
	capped: z.boolean(),
	others: z.array(z.string()),
	othersCapped: z.array(z.boolean()),
	distance: z.string(),
	duration: z.string(),
	splits: z.array(z.string()),
	stations: z.array(z.array(z.string())),
	// why: a draft an older build kept has none
	intervals: z.array(z.array(z.string())).default([])
});
export type Draft = z.infer<typeof Draft>;

const PieceProgress = z.strictObject({
	sessionDate: z.iso.date(),
	passed: z.int().nonnegative(),
	// why: the set step the athlete had reached; a block marked done ahead of them is on record too, so the records alone cannot tell where they were. An older build kept none
	reached: z.int().nonnegative().optional(),
	setupEndsAt: z.number().optional(),
	setsEnded: z.literal(true).optional(),
	fills: z.record(z.string(), z.string()),
	// why: results are entered as the work ends but saved with the session, so until then only this keeps them
	draft: Draft.optional(),
	// why: the undone record this draft corrects; without it the draft may be older than a record saved on another device
	corrects: z.string().optional()
});
export type PieceProgress = z.infer<typeof PieceProgress>;

export function rememberedPieces(storage: Storage = localStorage): PieceProgress | undefined {
	try {
		return PieceProgress.parse(JSON.parse(storage.getItem(piecesKey) ?? 'null'));
	} catch {
		return undefined;
	}
}

export const rememberPieces = (progress: PieceProgress, storage: Storage = localStorage): void => storage.setItem(piecesKey, JSON.stringify(progress));
