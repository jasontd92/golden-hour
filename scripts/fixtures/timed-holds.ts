import { PlanWeek, type PlanSession, type Prescription } from '#lib/domain/plan.ts';

const rewrites: Record<string, { seconds: number; secondsTo?: number; caption?: string }> = {
	'60 s hold': { seconds: 60 },
	'15-20 s hold, dip bars': { seconds: 15, secondsTo: 20, caption: 'dip bars' }
};

function timed(p: Prescription): Prescription {
	const hold = p.kind === 'fixedSets' && p.reps === 1 && p.caption !== undefined ? rewrites[p.caption] : undefined;
	if (p.kind !== 'fixedSets' || !hold) return p;
	return { kind: 'holdSets', movement: p.movement, sets: p.sets, ...hold, ...(p.rateEffort ? { rateEffort: p.rateEffort } : {}) };
}

// why: the coach's real week 2 was written before holds had their own kind, so its plank and L-sit are "reps: 1" with the time in the caption, which validation now refuses. A spec that needs a week the coach could return today reads it through this, which writes those two as the live week 2 has them; the frozen JSON stays as served, for the specs about old records and captions
export const withTimedHolds = (week: readonly PlanSession[]): PlanSession[] =>
	PlanWeek.parse(week.map((s) => ({ ...s, blocks: s.blocks.map((b) => ({ ...b, prescriptions: b.prescriptions.map(timed) })) })));
