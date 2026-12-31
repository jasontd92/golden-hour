import { openDB, type DBSchema } from 'idb';
import { isActivityRecord, isAwayRecord, isSetRecord, isTimeOffRecord, LogEntry, LogRecord, replaceSession, SessionLog, SessionRecord, sessionsByDate, type SessionsByDate, AnyRecord } from '#lib/domain/log.ts';
import { Away, AwayRecord } from '#lib/domain/away.ts';
import { Activity, ActivityRecord, TimeOff, TimeOffRecord, type DayRecords } from '#lib/domain/time-off.ts';

interface StoredRecord {
	id: string;
	record: AnyRecord;
	pending: 0 | 1;
}

interface LogDb extends DBSchema {
	records: { key: string; value: StoredRecord; indexes: { pending: number } };
}

export type Amendment = { [K in 'rpe' | 'note' | 'seconds' | 'reps' | 'load']?: LogEntry[K] | undefined };

export type TimeOffChange = Partial<Pick<TimeOff, 'to' | 'gear' | 'note' | 'reason'>>;

export type AwayChange = Partial<Pick<Away, 'to' | 'place'>>;

const isLive = (record: AnyRecord) => !record.deletedAt;

export interface LogStore {
	save(entry: LogEntry): Promise<LogRecord>;
	saveSession(session: SessionLog): Promise<SessionRecord>;
	undo(id: string, at?: Date): Promise<void>;
	amend(id: string, amendment: Amendment | ((set: LogRecord) => Amendment)): Promise<void>;
	saveTimeOff(timeOff: TimeOff): Promise<TimeOffRecord>;
	saveActivity(activity: Activity): Promise<ActivityRecord>;
	changeTimeOff(id: string, change: TimeOffChange): Promise<void>;
	saveAway(away: Away): Promise<AwayRecord>;
	changeAway(id: string, change: AwayChange): Promise<void>;
	days(): Promise<DayRecords>;
	merge(records: readonly AnyRecord[]): Promise<number>;
	entries(): Promise<LogRecord[]>;
	sessions(): Promise<SessionsByDate>;
	sessionOn(date: string): Promise<SessionRecord | undefined>;
	pending(limit: number): Promise<AnyRecord[]>;
	pendingCount(): Promise<number>;
	acknowledge(sent: AnyRecord[], accepted: string[]): Promise<number>;
	stillPending(sent: AnyRecord[]): Promise<number>;
	close(): void;
}

const withoutUndefined = <T extends object>(value: T): T =>
	Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

export async function openLogStore(name = 'golden-hour-log'): Promise<LogStore> {
	const db = await openDB<LogDb>(name, 1, {
		upgrade(db) {
			db.createObjectStore('records', { keyPath: 'id' }).createIndex('pending', 'pending');
		}
	});

	async function add<R extends AnyRecord>(record: R): Promise<R> {
		const tx = db.transaction('records', 'readwrite');
		await Promise.all([tx.store.add({ id: record.id, record, pending: 1 }), tx.done]);
		return record;
	}

	const all = async () => (await db.getAll('records')).map((stored) => stored.record);

	async function saveSession(session: SessionLog): Promise<SessionRecord> {
		const next = withoutUndefined(SessionLog.parse(session));
		const tx = db.transaction('records', 'readwrite');
		const existing = sessionsByDate((await tx.store.getAll()).map((stored) => stored.record)).get(next.sessionDate);
		const record = replaceSession(existing, next);
		const write = existing ? tx.store.put({ id: record.id, record, pending: 1 }) : tx.store.add({ id: record.id, record, pending: 1 });
		await Promise.all([write, tx.done]);
		return record;
	}

	async function revise(id: string, change: (record: AnyRecord) => AnyRecord): Promise<void> {
		const tx = db.transaction('records', 'readwrite');
		const stored = await tx.store.get(id);
		if (!stored) throw new Error(`No log entry ${id} to change.`);
		if (stored.record.deletedAt) throw new Error(`Log entry ${id} was undone.`);
		const record = AnyRecord.parse(withoutUndefined({ ...change(stored.record), revision: stored.record.revision + 1 }));
		await Promise.all([tx.store.put({ id, record, pending: 1 }), tx.done]);
	}

	return {
		save: async (entry) => add(LogRecord.parse(withoutUndefined({ ...LogEntry.parse(entry), revision: 1 }))),
		saveSession,
		undo: (id, at = new Date()) => revise(id, (record) => ({ ...record, deletedAt: at.toISOString() })),
		amend: (id, amendment) => revise(id, (record) => ({ ...record, ...(typeof amendment === 'function' ? amendment(LogRecord.parse(record)) : amendment) }) as AnyRecord),
		saveTimeOff: async (timeOff) => add(TimeOffRecord.parse(withoutUndefined({ ...TimeOff.parse(timeOff), revision: 1 }))),
		saveActivity: async (activity) => add(ActivityRecord.parse(withoutUndefined({ ...Activity.parse(activity), revision: 1 }))),
		changeTimeOff: (id, change) => revise(id, (record) => ({ ...record, ...change })),
		saveAway: async (away) => add(AwayRecord.parse({ ...Away.parse(away), revision: 1 })),
		changeAway: (id, change) => revise(id, (record) => ({ ...record, ...change })),
		async days() {
			const live = (await all()).filter(isLive);
			return { timeOff: live.filter(isTimeOffRecord), activities: live.filter(isActivityRecord), away: live.filter(isAwayRecord) };
		},
		async merge(records) {
			const tx = db.transaction('records', 'readwrite');
			let changed = 0;
			for (const record of records) {
				const stored = await tx.store.get(record.id);
				if (stored && stored.record.revision >= record.revision) continue;
				await tx.store.put({ id: record.id, record, pending: 0 });
				changed++;
			}
			await tx.done;
			return changed;
		},
		entries: async () => (await all()).filter((record): record is LogRecord => isLive(record) && isSetRecord(record)),
		sessions: async () => sessionsByDate((await all()).filter(isLive)),
		sessionOn: async (date) => sessionsByDate(await all()).get(date),
		async pending(limit) {
			return (await db.getAllFromIndex('records', 'pending', 1, limit)).map((stored) => stored.record);
		},
		pendingCount: () => db.countFromIndex('records', 'pending', 1),
		async acknowledge(sent, accepted) {
			const acceptedIds = new Set(accepted);
			const tx = db.transaction('records', 'readwrite');
			let marked = 0;
			for (const record of sent) {
				if (!acceptedIds.has(record.id)) continue;
				const stored = await tx.store.get(record.id);
				if (stored?.pending && stored.record.revision === record.revision) {
					await tx.store.put({ ...stored, pending: 0 });
					marked++;
				}
			}
			await tx.done;
			return marked;
		},
		async stillPending(sent) {
			const tx = db.transaction('records', 'readonly');
			const stored = await Promise.all(sent.map((record) => tx.store.get(record.id)));
			await tx.done;
			return stored.filter((s, i) => s?.pending && s.record.revision === sent[i]!.revision).length;
		},
		close: () => db.close()
	};
}
