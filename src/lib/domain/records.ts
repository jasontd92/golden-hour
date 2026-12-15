import type { AwayRecord } from './away.ts';
import type { AnyRecord, LogRecord, SessionRecord, SyncRecord } from './log.ts';
import type { ActivityRecord, TimeOffRecord } from './time-off.ts';

// why: reading the record needs no schema, so the first screen loads none of the validation (scripts/budgets.ts); log.ts re-exports these
const hasKind = (record: AnyRecord, kind: string) => 'kind' in record && record.kind === kind;
export const isSessionRecord = (record: AnyRecord): record is SessionRecord => hasKind(record, 'session');
export const isTimeOffRecord = (record: AnyRecord): record is TimeOffRecord => hasKind(record, 'timeOff');
export const isActivityRecord = (record: AnyRecord): record is ActivityRecord => hasKind(record, 'activity');
export const isAwayRecord = (record: AnyRecord): record is AwayRecord => hasKind(record, 'away');
export const isSetRecord = (record: AnyRecord): record is LogRecord => !('kind' in record);

export type SessionsByDate = ReadonlyMap<string, SessionRecord>;

const byLoggedAt = (a: AnyRecord, b: AnyRecord) => Date.parse(a.loggedAt) - Date.parse(b.loggedAt);
const preferred = (a: SessionRecord, b: SessionRecord) => Number(!a.deletedAt) - Number(!b.deletedAt) || byLoggedAt(a, b);

export function sessionsByDate(records: readonly AnyRecord[]): SessionsByDate {
	const byDate = new Map<string, SessionRecord>();
	for (const record of records.filter(isSessionRecord)) {
		const kept = byDate.get(record.sessionDate);
		if (!kept || preferred(record, kept) > 0) byDate.set(record.sessionDate, record);
	}
	return byDate;
}

export interface DayLog {
	sets: LogRecord[];
	session: SessionRecord | undefined;
}

export function dayLog(records: readonly SyncRecord[], date: string): DayLog {
	const session = sessionsByDate(records).get(date);
	return {
		sets: records.filter((r): r is LogRecord => isSetRecord(r) && r.sessionDate === date).toSorted(byLoggedAt),
		session: session?.deletedAt ? undefined : session
	};
}

