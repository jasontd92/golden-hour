import type { Observation } from './evolution-chart.ts';
import type { LiftEvidence, Result, ScoreType, Workout } from './history.ts';
import {
	bestOneRepMax,
	bestResult,
	displayScore,
	liftHistory,
	liftName,
	resultHistory,
	unrankedUnit,
	unitFor,
	type HistoryRow
} from './progress.ts';
import { formatScore } from './score.ts';
import { targetPoints, type TargetPoint } from './targets.ts';

export interface ProgressDetail {
	kind: 'benchmark' | 'lift';
	id: string;
	name: string;
	unit: string;
	scoreType: ScoreType;
	better: 'lower' | 'higher';
	best: string | undefined;
	bestUnit: string;
	bestOn: string | undefined;
	latest: string | undefined;
	latestUnit: string;
	latestOn: string | undefined;
	target: string | undefined;
	targetUnit: string;
	observations: Observation[];
	targets: TargetPoint[];
	history: HistoryRow[];
	about?: string[];
}

export function aboutWorkout(workout: Workout): string[] | undefined {
	const text = workout.description ?? workout.descriptions?.[0];
	const lines = text?.split(/\n|•|;\s/).map((line) => line.trim()).filter(Boolean) ?? [];
	return lines.length > 0 ? lines : undefined;
}

const unitNames: Record<ScoreType, string> = {
	time: 'time',
	load_lb: 'pounds',
	rounds_reps: 'rounds + reps',
	reps: 'reps',
	seconds: 'seconds',
	points: 'points',
	text: 'result',
	checkbox: 'result'
};

const midMonth = (date: string) => (date.length === 7 ? `${date}-15` : date);

function latestBefore(observations: readonly Observation[], date: string): Observation | undefined {
	return observations.filter((o) => o.date < date).at(-1);
}

export function benchmarkDetail(
	workout: Workout,
	results: readonly Result[],
	firstMonday: string
): ProgressDetail {
	const better = workout.score.better ?? 'higher';
	const observations = results
		.filter((r) => r.workout === workout.id && r.value !== undefined && r.date !== undefined && r.conflict === undefined)
		.map((r) => ({ date: midMonth(r.date ?? ''), value: r.value ?? 0 }))
		.toSorted((a, b) => a.date.localeCompare(b.date));
	const best = bestResult(workout, results).result;
	const latest = observations.at(-1);
	// why: Latest is the athlete's latest attempt, so an unranked one (stopped at the cap) that is newer than every ranked result is shown there
	const unranked = results
		.filter((r) => r.workout === workout.id && r.date !== undefined && r.conflict === undefined && unrankedUnit(r) !== undefined)
		.toSorted((a, b) => midMonth(a.date ?? '').localeCompare(midMonth(b.date ?? '')))
		.at(-1);
	const latestUnranked = unranked && (!latest || midMonth(unranked.date ?? '') > latest.date) ? unranked : undefined;
	const baseline = latestBefore(observations, firstMonday);
	const targets = baseline ? targetPoints('benchmark', workout.id, baseline.value) : [];
	const format = (value: number) => formatScore(value, workout.score.type);
	const about = aboutWorkout(workout);
	const bestShown = best ? displayScore(best, workout) : undefined;
	const latestShown = latest ? format(latest.value) : undefined;
	const targetShown = targets.at(-1) ? format(targets.at(-1)?.value ?? 0) : undefined;
	const unitOf = (shown: string | undefined) => (shown === undefined ? '' : unitFor(shown, workout.score.type));
	return {
		kind: 'benchmark',
		id: workout.id,
		name: workout.name,
		unit: unitNames[workout.score.type],
		scoreType: workout.score.type,
		better,
		best: bestShown,
		bestUnit: unitOf(bestShown),
		bestOn: best?.date,
		latest: latestUnranked ? displayScore(latestUnranked, workout) : latestShown,
		latestUnit: latestUnranked ? (unrankedUnit(latestUnranked) ?? '') : unitOf(latestShown),
		latestOn: latestUnranked ? latestUnranked.date : latest?.date,
		target: targetShown,
		targetUnit: unitOf(targetShown),
		observations,
		targets,
		history: resultHistory(workout, results),
		...(about ? { about } : {})
	};
}

export function liftDetail(id: string, evidence: readonly LiftEvidence[], firstMonday: string): ProgressDetail {
	const observations = evidence
		.filter((e) => e.reps === 1 && e.date !== null)
		.map((e) => ({ date: e.date ?? '', value: e.load }))
		.toSorted((a, b) => a.date.localeCompare(b.date));
	const best = bestOneRepMax(evidence);
	const latest = observations.at(-1);
	const baseline = latestBefore(observations, firstMonday);
	const targets = baseline ? targetPoints('lift', id, baseline.value) : [];
	return {
		kind: 'lift',
		id,
		name: liftName(id),
		unit: 'pounds',
		scoreType: 'load_lb',
		better: 'higher',
		best: best === undefined ? undefined : String(best),
		bestUnit: 'lb',
		bestOn: best === undefined ? undefined : observations.find((o) => o.value === best)?.date,
		latest: latest ? String(latest.value) : undefined,
		latestUnit: 'lb',
		latestOn: latest?.date,
		target: targets.at(-1) ? String(targets.at(-1)?.value) : undefined,
		targetUnit: 'lb',
		observations,
		targets,
		history: liftHistory(evidence)
	};
}
