import type { DayLog } from './log.ts';
import { isRoutine, type Block, type PlanSession, type Prescription } from './plan.ts';

export interface BlockProgress {
	done: number;
	total: number;
}

export function backOffAt(block: Block, prescriptionIndex: number): boolean {
	const p = block.prescriptions[prescriptionIndex];
	if (p?.kind !== 'percentSets') return false;
	return block.prescriptions.slice(0, prescriptionIndex).some((q) => q.kind === 'percentSets' && q.lift === p.lift);
}

function setCount(p: Prescription): number {
	switch (p.kind) {
		case 'percentSets':
			return p.sets.length;
		case 'fixedSets':
		case 'holdSets':
			return p.sets;
		case 'maxReps':
			return 1;
		case 'amrap':
		case 'emom':
		case 'forTime':
		case 'intervals':
		case 'steady':
		case 'freeText':
			return 0;
	}
}

const skippable = (block: Block, p: Prescription) => block.optional === true || (p.kind === 'fixedSets' && p.enterLoad === true);

export interface SetSlot {
	prescriptionIndex: number;
	setIndex: number;
	round: number;
}

export function setOrder(block: Block): SetSlot[] {
	if (isRoutine(block)) return [];
	const counts = block.prescriptions.map(setCount);
	if (!block.alternate)
		return counts
			.flatMap((count, prescriptionIndex) => Array.from({ length: count }, (_, setIndex) => ({ prescriptionIndex, setIndex })))
			.map((slot, round) => ({ ...slot, round }));
	return Array.from({ length: Math.max(0, ...counts) }, (_, setIndex) =>
		counts.flatMap((count, prescriptionIndex) => (setIndex < count ? [{ prescriptionIndex, setIndex, round: setIndex }] : []))
	).flat();
}

const slotOf = (order: SetSlot[], r: Pick<SetSlot, 'prescriptionIndex' | 'setIndex'>) =>
	order.findIndex((s) => s.prescriptionIndex === r.prescriptionIndex && s.setIndex === r.setIndex);

export function blockProgress(session: PlanSession, log: DayLog): BlockProgress[] {
	return session.blocks.map((block, blockIndex) => {
		const order = setOrder(block);
		const here = log.sets.filter((r) => r.blockIndex === blockIndex);
		const passed = log.session !== undefined || log.sets.some((r) => r.blockIndex > blockIndex);
		const last = Math.max(-1, ...here.map((r) => slotOf(order, r)));
		const done = order.filter((slot, i) => {
			const p = block.prescriptions[slot.prescriptionIndex];
			return here.some((r) => slotOf(order, r) === i) || (p !== undefined && skippable(block, p) && (passed || last > i));
		}).length;
		return order.length === 0 ? { done: log.session ? 1 : 0, total: 1 } : { done, total: order.length };
	});
}

const recordable = (p: Prescription | undefined) => p?.kind === 'percentSets' || p?.kind === 'holdSets' || (p?.kind === 'fixedSets' && p.enterLoad !== true);

// why: "Mark done" records prescribed values, so it only counts sets whose reps (or seconds) and load the plan states
export function unloggedRecordable(block: Block, blockIndex: number, log: DayLog): number {
	const here = log.sets.filter((r) => r.blockIndex === blockIndex);
	return setOrder(block).filter((slot) => recordable(block.prescriptions[slot.prescriptionIndex]) && !here.some((r) => r.prescriptionIndex === slot.prescriptionIndex && r.setIndex === slot.setIndex)).length;
}
