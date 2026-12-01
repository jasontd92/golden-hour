import type { LiftEvidence, LiftsFile, Result, Workout } from './history.ts';
import { benchmarkDetail, liftDetail } from './progress-detail.ts';
import type { HistoryEntry } from './search.ts';

export function historyEntries(workouts: readonly Workout[], results: readonly Result[], lifts: LiftsFile, firstMonday: string): HistoryEntry[] {
	return [
		...workouts.map((w) => ({
			...benchmarkDetail(w, results, firstMonday),
			aliases: w.aliases ?? [],
			words: [w.description ?? w.descriptions?.[0] ?? '', w.kind, ...(w.tags?.movements ?? [])].join(' ')
		})),
		...Object.entries(lifts).map(([id, evidence]: [string, LiftEvidence[]]) => ({
			...liftDetail(id, evidence, firstMonday),
			aliases: [],
			words: 'lift'
		}))
	];
}
