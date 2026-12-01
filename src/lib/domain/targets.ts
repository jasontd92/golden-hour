export type TargetChange = { add: number } | { scale: number };

export interface TargetStep {
	week: number;
	change: TargetChange;
}

export interface ProgressTarget {
	kind: 'benchmark' | 'lift';
	id: string;
	steps: readonly TargetStep[];
}

export const evolutionTargets: readonly ProgressTarget[] = [];

export interface TargetPoint {
	week: number;
	value: number;
}

const applied = (baseline: number, change: TargetChange) =>
	'add' in change ? baseline + change.add : Math.round(baseline * change.scale);

export function targetPoints(kind: ProgressTarget['kind'], id: string, baseline: number): TargetPoint[] {
	const target = evolutionTargets.find((t) => t.kind === kind && t.id === id);
	return (target?.steps ?? []).map((step) => ({ week: step.week, value: applied(baseline, step.change) }));
}
