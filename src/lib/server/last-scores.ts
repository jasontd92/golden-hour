import { lastScores, type PlanLastScores } from '#lib/domain/last-score.ts';
import { benchmarkWorkouts } from '#lib/domain/progress.ts';
import { results, workouts } from './history-data.ts';
import { loadPlan } from './plan.ts';

export function planLastScores(): PlanLastScores {
	const plan = loadPlan();
	const dates: Record<string, string[]> = {};
	for (const session of plan) for (const id of session.tests?.length === 1 ? session.tests : []) (dates[id] ??= []).push(session.date);
	const ids = new Set(plan.flatMap((session) => session.tests ?? []));
	const linked = new Set(benchmarkWorkouts(workouts, results).map((w) => w.id));
	return { history: lastScores(ids, workouts, results, linked), dates };
}
