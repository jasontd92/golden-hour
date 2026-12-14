import { localIsoDate, mondayOf } from './calendar.ts';
import type { HistoryInputs } from './logged-results.ts';
import type { PlanSession } from './plan.ts';

export interface ProgressInputs extends HistoryInputs {
	firstMonday: string;
	sessions: PlanSession[];
}

const totalLifts = ['back-squat', 'shoulder-press', 'deadlift'];

// why: only what a logged test can change: the plan's test days, the workouts they test with their history, and the CrossFit Total lifts
export function progressInputs(plan: readonly PlanSession[], history: HistoryInputs): ProgressInputs {
	const sessions = plan.filter((s) => s.tests !== undefined);
	const tested = new Set(sessions.flatMap((s) => s.tests ?? []));
	return {
		firstMonday: mondayOf(plan[0]?.date ?? localIsoDate(Date.now())),
		sessions,
		workouts: history.workouts.filter((w) => tested.has(w.id)),
		results: history.results.filter((r) => tested.has(r.workout)),
		lifts: Object.fromEntries(totalLifts.flatMap((id) => (history.lifts[id] ? [[id, history.lifts[id]]] : [])))
	};
}
