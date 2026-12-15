import { z } from 'zod';
import { ScoreType } from './history.ts';
import { MovementId } from './movements.ts';
import { SessionId } from './plan.ts';
import { AwayRecord } from './away.ts';
import { ActivityRecord, TimeOffRecord } from './time-off.ts';

const index = z.int().nonnegative();
const note = z.string().min(1).max(500);
const loggedAt = z.iso.datetime({ offset: true });
const deviceId = z.string().min(1).max(64);
const syncFields = { revision: z.int().positive(), deletedAt: z.iso.datetime({ offset: true }).optional() };

export const LogEntryId = z.uuid({ version: 'v7' });
export type LogEntryId = z.infer<typeof LogEntryId>;

export const LogEntry = z.strictObject({
	id: LogEntryId,
	sessionId: SessionId.optional(),
	sessionDate: z.iso.date(),
	blockIndex: index,
	prescriptionIndex: index,
	setIndex: index,
	movement: MovementId,
	load: z.number().positive().optional(),
	reps: z.int().nonnegative(),
	rpe: z.number().min(1).max(10).multipleOf(0.5).optional(),
	note: note.optional(),
	loggedAt,
	deviceId
});
export type LogEntry = z.infer<typeof LogEntry>;

export const LogRecord = LogEntry.extend(syncFields);
export type LogRecord = z.infer<typeof LogRecord>;

export const SessionScoreType = ScoreType.exclude(['text', 'checkbox']);
export type SessionScoreType = z.infer<typeof SessionScoreType>;

export const SessionScore = z.strictObject({
	blockIndex: index,
	prescriptionIndex: index,
	type: SessionScoreType,
	value: z.number().nonnegative()
});
export type SessionScore = z.infer<typeof SessionScore>;

export const maxRunMiles = 200;
export const maxRunSeconds = 48 * 3600;

export const RunLog = z
	.strictObject({
		distanceMi: z.number().positive().max(maxRunMiles).multipleOf(0.01).optional(),
		seconds: z.int().positive().max(maxRunSeconds).optional()
	})
	.refine((run) => run.distanceMi !== undefined || run.seconds !== undefined, 'A run log needs a distance or a time.');
export type RunLog = z.infer<typeof RunLog>;

export const maxSplitSeconds = 59 * 60 + 59;
export const maxSplits = 12;

// why: one entry per split the test asks for, in order; null is a split left blank
export const Splits = z
	.array(z.int().positive().max(maxSplitSeconds).nullable())
	.min(1)
	.max(maxSplits)
	.refine((splits) => splits.some((s) => s !== null), 'Splits need at least one time.');
export type Splits = z.infer<typeof Splits>;

export const SessionLog = z.strictObject({
	kind: z.literal('session'),
	id: LogEntryId,
	sessionId: SessionId.optional(),
	sessionDate: z.iso.date(),
	rpe: z.int().min(1).max(10),
	score: SessionScore.optional(),
	// why: a session with a second scored test keeps the first in score and the rest here, in plan order
	otherScores: z.array(SessionScore).min(1).max(8).optional(),
	run: RunLog.optional(),
	splits: Splits.optional(),
	note: note.optional(),
	loggedAt,
	deviceId
});
export type SessionLog = z.infer<typeof SessionLog>;

export const SessionRecord = SessionLog.extend(syncFields);
export type SessionRecord = z.infer<typeof SessionRecord>;

export const SyncRecord = z.union([LogRecord, SessionRecord]);
export type SyncRecord = z.infer<typeof SyncRecord>;

export const AnyRecord = z.union([LogRecord, SessionRecord, TimeOffRecord, ActivityRecord, AwayRecord]);
export type AnyRecord = z.infer<typeof AnyRecord>;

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

export const replaceSession = (existing: SessionRecord | undefined, next: SessionLog): SessionRecord =>
	SessionRecord.parse({ ...next, ...(existing ? { id: existing.id, revision: existing.revision + 1 } : { revision: 1 }) });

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

export const syncBatchLimit = 100;

export const SyncRequest = z.strictObject({ records: z.array(AnyRecord).min(1).max(syncBatchLimit) });
export type SyncRequest = z.infer<typeof SyncRequest>;

// why: every device pulls the whole record, sessions and sets included, so a test logged on the phone shows on the desktop too
export const PullResponse = z.strictObject({ records: z.array(AnyRecord) });
export type PullResponse = z.infer<typeof PullResponse>;

export const SyncResponse = z.strictObject({ accepted: z.array(LogEntryId) });
export type SyncResponse = z.infer<typeof SyncResponse>;
