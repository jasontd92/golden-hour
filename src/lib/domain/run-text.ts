import type { RunLog } from './log.ts';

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
