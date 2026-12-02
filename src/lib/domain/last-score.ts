import type { Result, Workout } from './history.ts';
import { displayScore } from './progress.ts';

export interface LastScore {
	workout: string;
	name: string;
	score: string;
	date: string;
	linked: boolean;
}

export function lastScores(ids: Iterable<string>, workouts: readonly Workout[], results: readonly Result[], linked: ReadonlySet<string>): Record<string, LastScore> {
	const out: Record<string, LastScore> = {};
	for (const id of ids) {
		const workout = workouts.find((w) => w.id === id);
		if (!workout) continue;
		const last = results
			.filter((r) => r.workout === id && r.value !== undefined && r.date !== undefined && r.conflict === undefined)
			.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0];
		if (last?.date) out[id] = { workout: id, name: workout.name, score: displayScore(last, workout), date: last.date, linked: linked.has(id) };
	}
	return out;
}

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from.length === 7 ? `${from}-15` : from)) / 86_400_000);

export function ago(date: string, today: string): string {
	const d = days(date, today);
	const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'} ago`;
	if (d <= 0) return 'today';
	if (d === 1) return 'yesterday';
	if (d < 7) return unit(d, 'day');
	if (d < 30) return unit(Math.floor(d / 7), 'week');
	if (d < 365) return unit(Math.max(1, Math.floor(d / 30.44)), 'month');
	return unit(Math.floor(d / 365.25), 'year');
}

export interface PlanLastScores {
	history: Record<string, LastScore>;
	dates: Record<string, string[]>;
}

export function lastBefore(id: string, scores: PlanLastScores, before: string, loggedScore: (date: string) => string | undefined): LastScore | undefined {
	const history = scores.history[id];
	for (const date of (scores.dates[id] ?? []).filter((d) => d < before).toSorted().reverse()) {
		const score = loggedScore(date);
		if (score !== undefined) return { workout: id, name: history?.name ?? id, score, date, linked: history?.linked ?? false };
	}
	return history && history.date < before ? history : undefined;
}
