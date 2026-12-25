import { getTableColumns, sql } from 'drizzle-orm';
import { LogRecord } from '#lib/domain/log.ts';
import type { Db } from './client.ts';
import { logEntries, type LogEntryRow } from './schema.ts';

const { id, ...updatable } = getTableColumns(logEntries);
const fromIncoming = Object.fromEntries(
	Object.entries(updatable).map(([key, column]) => [key, sql.raw(`excluded.${column.name}`)])
);

export function toRow(record: LogRecord, receivedAt: string): LogEntryRow {
	return {
		...record,
		sessionId: record.sessionId ?? null,
		load: record.load ?? null,
		seconds: record.seconds ?? null,
		rpe: record.rpe ?? null,
		note: record.note ?? null,
		deletedAt: record.deletedAt ?? null,
		receivedAt
	};
}

export function toRecord(row: LogEntryRow): LogRecord {
	const { receivedAt, sessionId, load, seconds, rpe, note, deletedAt, ...required } = row;
	return LogRecord.parse({
		...required,
		...(sessionId === null ? {} : { sessionId }),
		...(load === null ? {} : { load }),
		...(seconds === null ? {} : { seconds }),
		...(rpe === null ? {} : { rpe }),
		...(note === null ? {} : { note }),
		...(deletedAt === null ? {} : { deletedAt })
	});
}

export async function upsertLogRecords(db: Db, records: LogRecord[], receivedAt: string): Promise<void> {
	if (records.length === 0) return;
	await db
		.insert(logEntries)
		.values(records.map((record) => toRow(record, receivedAt)))
		.onConflictDoUpdate({
			target: logEntries.id,
			set: fromIncoming,
			setWhere: sql`excluded.revision > ${logEntries.revision}`
		});
}

export async function allLogRecords(db: Db): Promise<LogRecord[]> {
	return (await db.select().from(logEntries)).map(toRecord);
}

export async function logEntriesReadable(db: Db): Promise<boolean> {
	try {
		await db.select({ id: logEntries.id }).from(logEntries).limit(1);
		return true;
	} catch {
		return false;
	}
}
