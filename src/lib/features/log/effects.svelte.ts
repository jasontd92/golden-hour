import { untrack } from 'svelte';
import type { LogRecord, SessionRecord } from '#lib/domain/log.ts';
import { dayLog, type DayLog } from '#lib/domain/records.ts';
import { activitiesOn, dayState, type Activity, type ActivityRecord, type DayRecords, type DayState, type TimeOff, type TimeOffRecord } from '#lib/domain/time-off.ts';
import type { PlanSession } from '#lib/domain/plan.ts';
import type { Away, AwayRecord } from '#lib/domain/away.ts';
import { awayOn, whereabouts, type Whereabouts } from '#lib/domain/where.ts';
import type { AwayChange, TimeOffChange } from './store.ts';
import { deviceId, saveSyncToken, syncToken } from './device.ts';
import type { SyncLoop } from './effects.ts';
import type { LogFlow } from './flow.svelte.ts';
import { localLog } from './local.ts';
import { leadSeconds, phaseCue, timerAt, type Phase, type TimerRun, type TimerState } from '#lib/domain/interval-timer.ts';
import { lastBefore, type LastScore, type PlanLastScores } from '#lib/domain/last-score.ts';
import { formatScore } from '#lib/domain/score.ts';
import { beep, cue, unlockAudio } from '#lib/ui/beep.ts';
import { restLeftSeconds } from './rest.ts';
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

// why: a page reloaded mid-workout has no sound until a tap, and any tap will do
function soundOnTap(): () => void {
	document.addEventListener('click', unlockAudio);
	return () => document.removeEventListener('click', unlockAudio);
}

// why: a phone that locks itself stops the page's clock, and the cues with it
function keepAwake(): { check: () => void; release: () => void } {
	let lock: WakeLockSentinel | undefined;
	let released = false;
	const check = async () => {
		if (released || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
		const asked = await navigator.wakeLock.request('screen').catch(() => undefined);
		if (released) void asked?.release();
		else lock = asked;
	};
	void check();
	return {
		check: () => void check(),
		release: () => {
			released = true;
			void lock?.release();
		}
	};
}

export function restCountdown(endsAt: () => number | undefined, onEnd: () => void, onReady: () => void = () => undefined): { readonly left: number | undefined; readonly over: number | undefined } {
	let now = $state(Date.now());
	$effect(() => {
		const end = endsAt();
		if (end === undefined) return;
		let announced = Math.ceil((end - Date.now()) / 1000);
		const awake = announced > 0 ? keepAwake() : undefined;
		const tick = () => {
			now = Date.now();
			const left = Math.ceil((end - now) / 1000);
			const heard = announced - left === 1;
			announced = Math.min(announced, left);
			if (left <= 0) awake?.release();
			if (!heard || left < 0) return;
			if (left === 0) onEnd();
			else if (left <= 3) beep();
			else if (left === leadSeconds) onReady();
		};
		untrack(tick);
		const timer = setInterval(tick, 250);
		const onVisible = () => {
			tick();
			awake?.check();
		};
		document.addEventListener('visibilitychange', onVisible);
		const silence = soundOnTap();
		return () => {
			silence();
			awake?.release();
			clearInterval(timer);
			document.removeEventListener('visibilitychange', onVisible);
		};
	});
	return {
		get left() {
			const end = endsAt();
			return end === undefined ? undefined : restLeftSeconds(end, now);
		},
		get over() {
			const end = endsAt();
			return end === undefined || now < end ? undefined : Math.floor((now - end) / 1000);
		}
	};
}

export function timerTicker(
	getRun: () => TimerRun | undefined,
	getPhases: () => readonly Phase[],
	onfinish: (seconds: number) => void,
	// why: a hold that ends into a rest is followed by that rest's own cue
	soundsEnd: () => boolean = () => true
): { readonly now: number; sync: () => void } {
	let now = $state(Date.now());
	let finishedRun: number | undefined;
	// why: a tap changes the run and starts this effect again, and the phase that tap ended must still be heard
	let heard: { run: number; at: TimerState; when: number } | undefined;
	$effect(() => {
		const current = getRun();
		const phases = getPhases();
		if (!current) return;
		const awake = keepAwake();
		if (heard?.run !== current.startedAt) heard = { run: current.startedAt, at: timerAt(phases, current, Date.now()), when: Date.now() };
		const tick = () => {
			now = Date.now();
			const seen = timerAt(phases, current, now);
			const last = heard?.at ?? seen;
			const recent = heard !== undefined && now - heard.when < 1500;
			const change = phaseCue(last, seen);
			const countdown = !change && seen.left !== undefined && last.left !== undefined && last.left - seen.left === 1 && seen.left <= 3;
			if (recent) {
				if (change === 'mark') beep(true);
				else if (change && (change !== 'end' || soundsEnd())) cue(change);
				else if (countdown) beep();
			}
			heard = { run: current.startedAt, at: seen, when: now };
			if (seen.finished && finishedRun !== current.startedAt) {
				finishedRun = current.startedAt;
				onfinish(seen.total);
			}
		};
		const timer = setInterval(tick, 200);
		const silence = soundOnTap();
		const onVisible = () => {
			tick();
			awake.check();
		};
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			silence();
			clearInterval(timer);
			document.removeEventListener('visibilitychange', onVisible);
			awake.release();
		};
	});
	return {
		get now() {
			return now;
		},
		sync() {
			now = Date.now();
		}
	};
}

export function briefly(ms: number): { readonly active: boolean; start: () => void } {
	let since = $state<number | undefined>();
	$effect(() => {
		if (since === undefined) return;
		const timer = setTimeout(() => (since = undefined), ms);
		return () => clearTimeout(timer);
	});
	return {
		get active() {
			return since !== undefined;
		},
		start() {
			since = Date.now();
		}
	};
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
