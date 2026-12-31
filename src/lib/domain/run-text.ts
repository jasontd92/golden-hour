import type { RunLog } from './log.ts';
import { isRoutine, type PlanSession } from './plan.ts';

const work = (session: PlanSession) => session.blocks.filter((block) => !isRoutine(block));

export const steadyName = (session: PlanSession): string | undefined => work(session).find((block) => block.prescriptions.some((p) => p.kind === 'steady'))?.name;

// why: beside a score or interval times, a bare distance and time could mean the hard work, the easy run or the whole day; alone they need no name
export const runName = (session: PlanSession): string | undefined =>
	work(session).some((block) => block.prescriptions.some((p) => p.kind === 'amrap' || p.kind === 'forTime' || p.kind === 'intervals')) ? (steadyName(session) ?? 'Total') : undefined;

export function durationText(seconds: number): string {
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const rest = String(seconds % 60).padStart(2, '0');
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export function paceText(run: RunLog): string | undefined {
	if (run.distanceMi === undefined || run.seconds === undefined) return undefined;
	return durationText(Math.round(run.seconds / run.distanceMi));
}
