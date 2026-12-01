import { getTableColumns, sql } from 'drizzle-orm';
import { ActivityRecord, TimeOffRecord } from '#lib/domain/time-off.ts';
import type { Db } from './client.ts';
import { activities, timeOff } from './schema.ts';

const withoutNulls = (row: object) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null));

const fromIncoming = (table: typeof timeOff | typeof activities) =>
	Object.fromEntries(
		Object.entries(getTableColumns(table))
			.filter(([key]) => key !== 'id')
			.map(([key, column]) => [key, sql.raw(`excluded.${column.name}`)])
	);

const toTimeOffRow = ({ kind, from, to, ...record }: TimeOffRecord, receivedAt: string) => ({
	...record,
	fromDate: from,
	toDate: to ?? null,
	gear: record.gear ?? null,
	note: record.note ?? null,
	deletedAt: record.deletedAt ?? null,
	receivedAt
});

const toActivityRow = ({ kind, ...record }: ActivityRecord, receivedAt: string) => ({
	...record,
	note: record.note ?? null,
	deletedAt: record.deletedAt ?? null,
	receivedAt
});

export async function upsertTimeOff(db: Db, records: TimeOffRecord[], receivedAt: string): Promise<void> {
	if (records.length === 0) return;
	await db
		.insert(timeOff)
		.values(records.map((record) => toTimeOffRow(record, receivedAt)))
		.onConflictDoUpdate({ target: timeOff.id, set: fromIncoming(timeOff), setWhere: sql`excluded.revision > ${timeOff.revision}` });
}

export async function upsertActivities(db: Db, records: ActivityRecord[], receivedAt: string): Promise<void> {
	if (records.length === 0) return;
	await db
		.insert(activities)
		.values(records.map((record) => toActivityRow(record, receivedAt)))
		.onConflictDoUpdate({ target: activities.id, set: fromIncoming(activities), setWhere: sql`excluded.revision > ${activities.revision}` });
}

export async function allTimeOff(db: Db): Promise<TimeOffRecord[]> {
	return (await db.select().from(timeOff)).map(({ receivedAt, fromDate, toDate, ...row }) =>
		TimeOffRecord.parse({ kind: 'timeOff', ...withoutNulls({ ...row, from: fromDate, to: toDate }) })
	);
}

export async function allActivities(db: Db): Promise<ActivityRecord[]> {
	return (await db.select().from(activities)).map(({ receivedAt, ...row }) => ActivityRecord.parse({ kind: 'activity', ...withoutNulls(row) }));
}

export async function dayRecordsReadable(db: Db): Promise<boolean> {
	try {
		await db.select({ id: timeOff.id }).from(timeOff).limit(1);
		await db.select({ id: activities.id }).from(activities).limit(1);
		return true;
	} catch {
		return false;
	}
}
