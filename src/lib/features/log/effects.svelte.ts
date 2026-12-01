import { untrack } from 'svelte';
import { dayLog, type DayLog, type LogRecord, type SessionRecord } from '#lib/domain/log.ts';
import { loggedDates } from '#lib/domain/plan-grid.ts';
import { activitiesOn, dayState, type Activity, type ActivityRecord, type DayRecords, type DayState, type TimeOff, type TimeOffRecord } from '#lib/domain/time-off.ts';
import type { PlanSession } from '#lib/domain/plan.ts';
import type { TimeOffChange } from './store.ts';
import { saveSyncToken, syncToken } from './device.ts';
import { startSyncLoop, type SyncLoop } from './effects.ts';
import type { LogFlow } from './flow.svelte.ts';
import { localLog } from './local.ts';
import { restLeftSeconds } from './rest.ts';
import { httpPuller, httpTransport, pullRecords } from './sync.ts';

let online = $state(true);
let pending = $state(0);
let hasToken = $state(false);
let rejected = $state(false);
let loop: SyncLoop | undefined;
let records = $state.raw<readonly (LogRecord | SessionRecord)[]>([]);
let days = $state.raw<DayRecords>({ timeOff: [], activities: [] });
let loaded = $state(false);
let refreshRecords: () => void = () => undefined;
const logged = $derived(loggedDates(records));

export const loggedSessions = {
	get dates() {
		return logged;
	},
	on(date: string): DayLog {
		return dayLog(records, date);
	},
	get loaded() {
		return loaded;
	},
	state(date: string, session: PlanSession | undefined, today: string): DayState {
		return dayState(date, session, dayLog(records, date), days.timeOff, today);
	},
	activities(date: string): ActivityRecord[] {
		return activitiesOn(days.activities, date);
	}
};

function changed(): void {
	refreshRecords();
	requestSync();
}

export const dayRecords = {
	async addTimeOff(timeOff: TimeOff): Promise<TimeOffRecord> {
		const saved = await (await localLog()).saveTimeOff(timeOff);
		changed();
		return saved;
	},
	async addActivity(activity: Activity): Promise<ActivityRecord> {
		const saved = await (await localLog()).saveActivity(activity);
		changed();
		return saved;
	},
	async changeTimeOff(id: string, change: TimeOffChange): Promise<void> {
		await (await localLog()).changeTimeOff(id, change);
		changed();
	},
	async remove(id: string): Promise<void> {
		await (await localLog()).undo(id);
		changed();
	}
};

export function trackLoggedSessions(): void {
	$effect(() => {
		let stopped = false;
		const refresh = () => {
			void localLog()
				.then(async (store) => ({ found: [...(await store.entries()), ...(await store.sessions()).values()], day: await store.days() }))
				.then(({ found, day }) => {
					if (stopped) return;
					records = found;
					days = day;
					loaded = true;
				})
				.catch(() => undefined);
		};
		refreshRecords = refresh;
		refresh();
		document.addEventListener('visibilitychange', refresh);
		window.addEventListener('focus', refresh);
		return () => {
			stopped = true;
			document.removeEventListener('visibilitychange', refresh);
			window.removeEventListener('focus', refresh);
		};
	});
}

export const logSync = {
	get online() {
		return online;
	},
	get pending() {
		return pending;
	},
	get hasToken() {
		return hasToken;
	},
	get notSynced() {
		return pending > 0 && (!hasToken || rejected);
	}
};

async function countPending(): Promise<void> {
	pending = await (await localLog()).pendingCount();
}

function pullFromServer(): void {
	const token = syncToken();
	if (!token || !navigator.onLine) return;
	void localLog()
		.then((store) => pullRecords(store, httpPuller(token)))
		.then((merged) => {
			if (merged > 0) refreshRecords();
		})
		.catch(() => undefined);
}

export function requestSync(): void {
	void countPending();
	loop?.request();
}

export function useSyncToken(token: string): void {
	saveSyncToken(token);
	hasToken = Boolean(syncToken());
	rejected = false;
	requestSync();
	pullFromServer();
}

export function keepSyncing(): void {
	$effect(() => {
		let stopped = false;
		const connectivity = () => {
			online = navigator.onLine;
		};
		connectivity();
		hasToken = Boolean(syncToken());
		const pullWhenShown = () => {
			if (document.visibilityState === 'visible') pullFromServer();
		};
		window.addEventListener('online', connectivity);
		window.addEventListener('offline', connectivity);
		document.addEventListener('visibilitychange', pullWhenShown);
		pullWhenShown();
		void localLog().then((store) => {
			if (stopped) return;
			loop = startSyncLoop(
				store,
				() => {
					const token = syncToken();
					return token ? httpTransport(token) : undefined;
				},
				(outcome) => {
					rejected = outcome.kind === 'unauthorized';
					void countPending();
				}
			);
			void countPending();
		});
		return () => {
			stopped = true;
			loop?.stop();
			loop = undefined;
			window.removeEventListener('online', connectivity);
			window.removeEventListener('offline', connectivity);
			document.removeEventListener('visibilitychange', pullWhenShown);
		};
	});
}

const vibrate = () => {
	if ('vibrate' in navigator) navigator.vibrate([200, 100, 200]);
};

export function restCountdown(endsAt: () => number | undefined): { readonly left: number | undefined } {
	let now = $state(Date.now());
	$effect(() => {
		const end = endsAt();
		if (end === undefined) return;
		let running = end > Date.now();
		const tick = () => {
			now = Date.now();
			if (running && now >= end) {
				running = false;
				vibrate();
			}
		};
		tick();
		const timer = setInterval(tick, 250);
		document.addEventListener('visibilitychange', tick);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', tick);
		};
	});
	return {
		get left() {
			const end = endsAt();
			return end === undefined ? undefined : restLeftSeconds(end, now);
		}
	};
}

export function resumeOnOpen(flow: LogFlow): void {
	$effect(() => {
		void untrack(() => flow.resume());
	});
}
