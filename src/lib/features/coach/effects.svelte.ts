const seenKey = 'golden-hour.coach-seen';

let seen = $state<string | undefined>(undefined);
let loaded = $state(false);

// why: the Today row stands for the coach's reply; once the athlete has opened Coach it has been read, on this device
export const coachSeen = {
	get loaded() {
		return loaded;
	},
	isNew(at: string | undefined): boolean {
		return loaded && at !== undefined && (seen === undefined || at > seen);
	},
	load(storage: Storage = localStorage): void {
		seen = storage.getItem(seenKey) ?? undefined;
		loaded = true;
	},
	markSeen(at: string | undefined, storage: Storage = localStorage): void {
		if (at === undefined || (seen !== undefined && seen >= at)) return;
		storage.setItem(seenKey, at);
		seen = at;
	}
};

export function trackCoachSeen(): void {
	$effect(() => {
		if (!coachSeen.loaded) coachSeen.load();
	});
}

export function markCoachSeen(at: () => string | undefined): void {
	$effect(() => {
		coachSeen.load();
		coachSeen.markSeen(at());
	});
}
