import type { DayLog } from './log.ts';
import type { Block, PlanSession, Prescription } from './plan.ts';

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

export function blockProgress(session: PlanSession, log: DayLog): BlockProgress[] {
	return session.blocks.map((block, blockIndex) => {
		let done = 0;
		let total = 0;
		block.prescriptions.forEach((p, prescriptionIndex) => {
			const here = log.sets.filter((r) => r.blockIndex === blockIndex && r.prescriptionIndex === prescriptionIndex);
			const passed =
				log.session !== undefined ||
				log.sets.some((r) => r.blockIndex > blockIndex || (r.blockIndex === blockIndex && r.prescriptionIndex > prescriptionIndex));
			for (let setIndex = 0; setIndex < setCount(p); setIndex++) {
				total += 1;
				const later = passed || here.some((r) => r.setIndex > setIndex);
				if (here.some((r) => r.setIndex === setIndex) || (skippable(block, p) && later)) done += 1;
			}
		});
		return total === 0 ? { done: log.session ? 1 : 0, total: 1 } : { done, total };
	});
}
