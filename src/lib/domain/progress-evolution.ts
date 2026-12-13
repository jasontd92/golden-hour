import type { WeekValue } from './evolution-chart.ts';
import type { PlanSession } from './plan.ts';
import { attemptDates, trainingMaxByWeek } from './plan-grid.ts';
import type { ProgressDetail } from './progress-detail.ts';
import { chartRanges, type ChartRange } from './range-chart.ts';

export interface EvolutionContext {
	firstMonday: string;
	trainingMaxes: WeekValue[];
}

export type ProgressRange = 'Evolution' | ChartRange;

export function evolutionContext(
	plan: readonly PlanSession[],
	detail: Pick<ProgressDetail, 'kind' | 'id' | 'targets'>,
	firstMonday: string
): EvolutionContext | undefined {
	const trainingMaxes = detail.kind === 'lift' ? trainingMaxByWeek(plan, detail.id.replaceAll('-', '_')) : [];
	const planned = attemptDates(plan, detail.kind, detail.id).length > 0;
	return planned || trainingMaxes.length > 0 || detail.targets.length > 0 ? { firstMonday, trainingMaxes } : undefined;
}

export const progressRanges = (evolution: EvolutionContext | undefined): readonly ProgressRange[] =>
	evolution ? ['Evolution', ...chartRanges] : chartRanges;

export const defaultRange = (evolution: EvolutionContext | undefined): ProgressRange => (evolution ? 'Evolution' : 'All');
