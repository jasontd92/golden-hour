import { getTableColumns, sql } from 'drizzle-orm';
import { SessionRecord } from '#lib/domain/log.ts';
import type { Db } from './client.ts';
import { sessionLogs, type SessionLogRow } from './schema.ts';

const { id, ...updatable } = getTableColumns(sessionLogs);
const fromIncoming = Object.fromEntries(
	Object.entries(updatable).map(([key, column]) => [key, sql.raw(`excluded.${column.name}`)])
);

export function toSessionRow({ kind, score, otherScores, run, splits, roundTimes, stationReps, intervalTimes, ...record }: SessionRecord, receivedAt: string): SessionLogRow {
	return {
		...record,
		sessionId: record.sessionId ?? null,
		scoreBlockIndex: score?.blockIndex ?? null,
		scorePrescriptionIndex: score?.prescriptionIndex ?? null,
		scoreType: score?.type ?? null,
		scoreValue: score?.value ?? null,
		otherScores: otherScores === undefined ? null : JSON.stringify(otherScores),
		runDistanceMi: run?.distanceMi ?? null,
		runSeconds: run?.seconds ?? null,
		splits: splits === undefined ? null : JSON.stringify(splits),
		roundTimes: roundTimes === undefined ? null : JSON.stringify(roundTimes),
		stationReps: stationReps === undefined ? null : JSON.stringify(stationReps),
		intervalTimes: intervalTimes === undefined ? null : JSON.stringify(intervalTimes),
		note: record.note ?? null,
		deletedAt: record.deletedAt ?? null,
		receivedAt
	};
}

export function toSessionRecord(row: SessionLogRow): SessionRecord {
	const { receivedAt, sessionId, scoreBlockIndex, scorePrescriptionIndex, scoreType, scoreValue, otherScores, runDistanceMi, runSeconds, splits, roundTimes, stationReps, intervalTimes, note, deletedAt, ...required } = row;
	const run = { ...(runDistanceMi === null ? {} : { distanceMi: runDistanceMi }), ...(runSeconds === null ? {} : { seconds: runSeconds }) };
	const score = scoreType === null ? {} : { score: { blockIndex: scoreBlockIndex, prescriptionIndex: scorePrescriptionIndex, type: scoreType, value: scoreValue } };
	return SessionRecord.parse({
		kind: 'session',
		...required,
		...score,
		...(Object.keys(run).length === 0 ? {} : { run }),
		...(splits === null ? {} : { splits: JSON.parse(splits) as unknown }),
		...(roundTimes === null ? {} : { roundTimes: JSON.parse(roundTimes) as unknown }),
		...(stationReps === null ? {} : { stationReps: JSON.parse(stationReps) as unknown }),
		...(intervalTimes === null ? {} : { intervalTimes: JSON.parse(intervalTimes) as unknown }),
		...(otherScores === null ? {} : { otherScores: JSON.parse(otherScores) as unknown }),
		...(sessionId === null ? {} : { sessionId }),
		...(note === null ? {} : { note }),
		...(deletedAt === null ? {} : { deletedAt })
	});
}

export async function upsertSessionRecords(db: Db, records: SessionRecord[], receivedAt: string): Promise<void> {
	if (records.length === 0) return;
	await db
		.insert(sessionLogs)
		.values(records.map((record) => toSessionRow(record, receivedAt)))
		.onConflictDoUpdate({
			target: sessionLogs.id,
			set: fromIncoming,
			setWhere: sql`excluded.revision > ${sessionLogs.revision}`
		});
}

export async function allSessionRecords(db: Db): Promise<SessionRecord[]> {
	return (await db.select().from(sessionLogs)).map(toSessionRecord);
}

export async function sessionLogsReadable(db: Db): Promise<boolean> {
	try {
		await db.select({ id: sessionLogs.id }).from(sessionLogs).limit(1);
		return true;
	} catch {
		return false;
	}
}
