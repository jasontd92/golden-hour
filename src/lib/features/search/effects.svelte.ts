import { resolve } from '$app/paths';
import { historySearch, type HistoryEntry, type SearchEntry } from '#lib/domain/search.ts';

class Index<Entry> {
	entries = $state.raw<Entry[]>([]);
	failed = $state(false);
	#started = false;
	readonly #url: () => string;

	constructor(url: () => string) {
		this.#url = url;
	}

	load(): void {
		if (this.#started) return;
		this.#started = true;
		void this.#fetch();
	}

	async #fetch(): Promise<void> {
		try {
			const response = await fetch(this.#url());
			if (!response.ok) throw new Error(String(response.status));
			this.entries = (await response.json()) as Entry[];
			this.failed = false;
		} catch {
			this.failed = true;
			this.#started = false;
		}
	}
}

export const evolution = new Index<SearchEntry>(() => resolve('/plan-search.json'));
const history = new Index<HistoryEntry>(() => resolve('/progress/history.json'));

export const trainingHistory = {
	get searchable(): SearchEntry[] {
		return historySearch(history.entries);
	},
	get failed() {
		return history.failed;
	},
	find: (key: string): HistoryEntry | undefined => history.entries.find((e) => `${e.kind}:${e.id}` === key),
	load: () => history.load()
};

export function loadHistoryFor(key: () => string): void {
	$effect(() => {
		if (key()) trainingHistory.load();
	});
}
