import { untrack } from 'svelte';
import type { LogRecord, SessionRecord } from '#lib/domain/log.ts';
import { dayLog, type DayLog } from '#lib/domain/records.ts';
import { activitiesOn, dayState, type Activity, type ActivityRecord, type DayRecords, type DayState, type TimeOff, type TimeOffRecord } from '#lib/domain/time-off.ts';
import type { PlanSession } from '#lib/domain/plan.ts';
import type { Away, AwayRecord } from '#lib/domain/away.ts';
import { awayOn, whereabouts, type Whereabouts } from '#lib/domain/where.ts';
import type { Correctable } from './correct.ts';
import type { AwayChange, TimeOffChange } from './store.ts';
import { deviceId, saveSyncToken, syncToken } from './device.ts';
import type { SyncLoop } from './effects.ts';
import type { LogFlow } from './flow.svelte.ts';
import { localLog } from './local.ts';
import { lastBefore, type LastScore, type PlanLastScores } from '#lib/domain/last-score.ts';
import { formatScore } from '#lib/domain/score.ts';
// why: the sync client parses every record kind, so it loads after the first screen, not with it (scripts/budgets.ts)
const syncClient = () => Promise.all([import('./sync.ts'), import('./effects.ts')]);

let online = $state(true);
let pending = $state(0);
let hasToken = $state(false);
let rejected = $state(false);
let loop: SyncLoop | undefined;
let records = $state.raw<readonly (LogRecord | SessionRecord)[]>([]);
let days = $state.raw<DayRecords>({ timeOff: [], activities: [], away: [] });
let loaded = $state(false);
let refreshRecords: () => void = () => undefined;

export const loggedSessions = {
	get records(): readonly (LogRecord | SessionRecord)[] {
		return records;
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
	},
	where(date: string, session: Pick<PlanSession, 'location'> | undefined): Whereabouts | undefined {
		return whereabouts(days.away, date, session);
	},
	awayRecord(date: string): AwayRecord | undefined {
		return awayOn(days.away, date);
	},
	lastScores(session: PlanSession, scores: PlanLastScores): LastScore[] {
		const scoreOn = (date: string) => {
			const score = dayLog(records, date).session?.score;
			return score ? formatScore(score.value, score.type) : undefined;
		};
		return (session.tests ?? []).flatMap((id) => {
			const last = lastBefore(id, scores, session.date, scoreOn);
			return last ? [last] : [];
		});
	}
};

function changed(): void {
	refreshRecords();
	requestSync();
}

export const dayRecords = {
	async markDone(session: PlanSession, blockIndex: number): Promise<string[]> {
		const { markBlockDone } = await import('./mark-done.ts');
		const ids = await markBlockDone(await localLog(), session, blockIndex, deviceId());
		changed();
		return ids;
	},
	async unmark(ids: readonly string[]): Promise<void> {
		const store = await localLog();
		for (const id of ids) await store.undo(id).catch(() => undefined);
		changed();
	},
	async correct(id: string, field: Correctable, direction: 1 | -1): Promise<void> {
		const { correctSet } = await import('./correct.ts');
		await correctSet(await localLog(), id, field, direction);
		changed();
	},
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
	async addAway(away: Away): Promise<AwayRecord> {
		const saved = await (await localLog()).saveAway(away);
		changed();
		return saved;
	},
	async changeAway(id: string, change: AwayChange): Promise<void> {
		await (await localLog()).changeAway(id, change);
		changed();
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
	},
	// why: DESIGN.md §4 Sync, synced draws nothing; offline and pending are muted; a set that cannot leave the device (no token, or the token refused) needs the athlete
	get state(): SyncState {
		if (!online) return 'offline';
		if (this.notSynced) return 'failed';
		return pending > 0 ? 'pending' : 'synced';
	}
};

export type SyncState = 'synced' | 'pending' | 'offline' | 'failed';

async function countPending(): Promise<void> {
	pending = await (await localLog()).pendingCount();
}

function pullFromServer(): void {
	const token = syncToken();
	if (!token || !navigator.onLine) return;
	void Promise.all([localLog(), syncClient()])
		.then(([store, [{ pullRecords, httpPuller }]]) => pullRecords(store, httpPuller(token)))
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
		void Promise.all([localLog(), syncClient()]).then(([store, [{ httpTransport }, { startSyncLoop }]]) => {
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

export function resumeOnOpen(flow: LogFlow): void {
	$effect(() => {
		void untrack(() => flow.resume());
	});
}

// why: a timer folded away behind the fields still fills its own the moment it ends
export function followTimers(flow: LogFlow): void {
	$effect(() => {
		if (flow.savedSession || !(flow.entering || (flow.onSession && !flow.piece))) return;
		const timer = setInterval(() => flow.readTimers(), 500);
		return () => clearInterval(timer);
	});
}

export function keepDrafts(flow: LogFlow): void {
	$effect(() => flow.keepDraft());
}

// why: a phone put down or a screen left does not always blur the field, so what was typed is saved then too
export function keepNote(flow: LogFlow): void {
	$effect(() => {
		const save = () => void flow.saveNote();
		const onHidden = () => {
			if (document.visibilityState === 'hidden') save();
		};
		document.addEventListener('visibilitychange', onHidden);
		return () => {
			document.removeEventListener('visibilitychange', onHidden);
			save();
		};
	});
}
