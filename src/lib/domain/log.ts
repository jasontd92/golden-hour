import { z } from 'zod';
import { ScoreType } from './history.ts';
import { MovementId } from './movements.ts';
import { maxHoldSeconds, SessionId } from './plan.ts';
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
	// why: a hold is one rep of this many seconds; a hold logged before the app timed them has no seconds
	seconds: z.int().nonnegative().max(maxHoldSeconds).optional(),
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

export const maxRoundTimes = 100;

// why: the time of each round the athlete tapped done on the timer (an AMRAP, or for time over more than one round), in order
export const RoundTimes = z.strictObject({
	blockIndex: index,
	prescriptionIndex: index,
	seconds: z.array(z.int().nonnegative().max(maxSplitSeconds)).min(1).max(maxRoundTimes)
});
export type RoundTimes = z.infer<typeof RoundTimes>;

// why: the time of each round of an interval workout (4 x 800 m), in order; null is a round left blank
export const IntervalTimes = z
	.strictObject({
		blockIndex: index,
		prescriptionIndex: index,
		seconds: z.array(z.int().positive().max(maxSplitSeconds).nullable()).min(1).max(maxRoundTimes)
	})
	.refine((times) => times.seconds.some((s) => s !== null), 'Interval times need at least one time.');
export type IntervalTimes = z.infer<typeof IntervalTimes>;

export const maxStationReps = 999;
export const maxStationGrid = 12;

// why: reps at each station of each round of an interval workout of timed stations (Fight Gone Bad); reps[round][station], null is left blank
export const StationReps = z
	.strictObject({
		blockIndex: index,
		prescriptionIndex: index,
		reps: z.array(z.array(z.int().nonnegative().max(maxStationReps).nullable()).min(1).max(maxStationGrid)).min(1).max(maxStationGrid)
	})
	.refine((s) => s.reps.some((round) => round.some((r) => r !== null)), 'Station reps need at least one count.');
export type StationReps = z.infer<typeof StationReps>;

export const stationTotal = (s: StationReps): number => s.reps.flat().reduce<number>((sum, r) => sum + (r ?? 0), 0);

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
	roundTimes: RoundTimes.optional(),
	stationReps: StationReps.optional(),
	// why: one entry per interval workout of the day, in plan order
	intervalTimes: z.array(IntervalTimes).min(1).max(8).optional(),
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

export { dayLog, isActivityRecord, isAwayRecord, isSessionRecord, isSetRecord, isTimeOffRecord, sessionsByDate, type DayLog, type SessionsByDate } from './records.ts';

export const replaceSession = (existing: SessionRecord | undefined, next: SessionLog): SessionRecord =>
	SessionRecord.parse({ ...next, ...(existing ? { id: existing.id, revision: existing.revision + 1 } : { revision: 1 }) });

export const syncBatchLimit = 100;

export const SyncRequest = z.strictObject({ records: z.array(AnyRecord).min(1).max(syncBatchLimit) });
export type SyncRequest = z.infer<typeof SyncRequest>;

// why: every device pulls the whole record, sessions and sets included, so a test logged on the phone shows on the desktop too
export const PullResponse = z.strictObject({ records: z.array(AnyRecord) });
export type PullResponse = z.infer<typeof PullResponse>;

export const SyncResponse = z.strictObject({ accepted: z.array(LogEntryId) });
export type SyncResponse = z.infer<typeof SyncResponse>;
