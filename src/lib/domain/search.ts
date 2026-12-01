import { monthDay, weekdayName, weekdayShort } from './calendar.ts';
import type { LiftEvidence, LiftsFile, Result, Workout } from './history.ts';
import type { PlanSession } from './plan.ts';
import { benchmarkDetail, liftDetail, type ProgressDetail } from './progress-detail.ts';

export interface SearchEntry {
	key: string;
	title: string;
	note: string;
	words: string;
}

export interface HistoryEntry extends ProgressDetail {
	aliases: string[];
	words: string;
}

const plainWords = (text: string) => text.toLowerCase().replaceAll(/[_-]/g, ' ');

function strings(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	return typeof value === 'object' && value !== null ? Object.values(value).flatMap(strings) : [];
}

export function planEntries(plan: readonly PlanSession[]): SearchEntry[] {
	return plan.map((session) => ({
		key: session.date,
		title: session.title,
		note: `${weekdayShort(session.date)} ${monthDay(session.date)}`,
		words: [
			`week ${session.week}`,
			weekdayName(session.date),
			...session.blocks.flatMap((b) => [b.name, ...strings(b.prescriptions)])
		].join(' ')
	}));
}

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

export function historySearch(entries: readonly HistoryEntry[]): SearchEntry[] {
	return entries.map((e) => ({
		key: `${e.kind}:${e.id}`,
		title: e.name,
		note: e.history.length === 1 ? '1 result' : `${e.history.length} results`,
		words: [...e.aliases, e.words].join(' ')
	}));
}

export function search(entries: readonly SearchEntry[], query: string, limit = 12): SearchEntry[] {
	const terms = plainWords(query).split(/\s+/).filter(Boolean);
	if (terms.length === 0) return [];
	return entries
		.flatMap((entry, order) => {
			const title = plainWords(entry.title);
			const all = `${title} ${plainWords(entry.note)} ${plainWords(entry.words)}`;
			if (!terms.every((term) => all.includes(term))) return [];
			const rank = title.startsWith(terms.join(' ')) ? 0 : terms.every((term) => title.includes(term)) ? 1 : 2;
			return [{ entry, rank, order }];
		})
		.toSorted((a, b) => a.rank - b.rank || a.order - b.order)
		.slice(0, limit)
		.map(({ entry }) => entry);
}
