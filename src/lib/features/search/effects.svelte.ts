import { resolve } from '$app/paths';
import { historySearch, type HistoryEntry, type SearchEntry } from '#lib/domain/search.ts';

let entries = $state.raw<HistoryEntry[]>([]);
let failed = $state(false);
let pending: Promise<void> | undefined;

async function fetchHistory(): Promise<void> {
	try {
		const response = await fetch(resolve('/progress/history.json'));
		if (!response.ok) throw new Error(String(response.status));
		entries = (await response.json()) as HistoryEntry[];
		failed = false;
	} catch {
		failed = true;
		pending = undefined;
	}
}

export const trainingHistory = {
	get searchable(): SearchEntry[] {
		return historySearch(entries);
	},
	get failed() {
		return failed;
	},
	find(key: string): HistoryEntry | undefined {
		return entries.find((e) => `${e.kind}:${e.id}` === key);
	},
	load(): void {
		pending ??= fetchHistory();
	}
};

export function loadHistoryFor(key: () => string): void {
	$effect(() => {
		if (key()) trainingHistory.load();
	});
}
