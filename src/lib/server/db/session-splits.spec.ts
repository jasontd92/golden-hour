import { describe, expect, it } from 'vitest';
import { SessionLog, SessionRecord, SyncRequest } from '#lib/domain/log.ts';
import { openDb } from './client.ts';
import { bundledMigrations, migrateDb } from './migrate.ts';
import { allSessionRecords, toSessionRecord, toSessionRow, upsertSessionRecords } from './session-logs.ts';

const mile: SessionRecord = {
	kind: 'session',
	id: '019b4c00-0000-7000-8000-000000000001',
	sessionId: 'evo5-w04-wed',
	sessionDate: '2026-12-23',
	rpe: 9,
	splits: [91, null, 90, 84],
	loggedAt: '2026-12-23T08:00:00.000-07:00',
	deviceId: 'phone-1',
	revision: 1
};
const { splits: _, ...withoutSplits } = mile;
const { revision: __, ...logFields } = withoutSplits;

describe('the domain schema for splits', () => {
	it('a session log takes splits as whole seconds, with null for a blank (rules out strings, or blanks dropped)', () => {
		expect(SessionLog.parse({ ...logFields, splits: [91, null, 90, 84] }).splits).toEqual([91, null, 90, 84]);
		expect(SessionRecord.parse(mile).splits).toEqual([91, null, 90, 84]);
	});

	it('an old log without splits still parses, with no splits key (rules out a required field breaking stored logs)', () => {
		expect(SessionRecord.parse(withoutSplits)).not.toHaveProperty('splits');
	});

	it.each([
		['strings', ['1:31']],
		['zero', [0, 91]],
		['a fraction', [91.5]],
		['an hour or more', [3600]],
		['an empty list', []],
		['all blank', [null, null, null, null]],
		['more than 12', Array(13).fill(90)]
	])('refuses splits that are %s (rules out storing what the field cannot show)', (_, splits) => {
		expect(SessionRecord.safeParse({ ...mile, splits }).success).toBe(false);
	});

	it('a sync request keeps the splits on a session record (rules out the union stripping them)', () => {
		const [record] = SyncRequest.parse({ records: [mile] }).records;
		expect(record).toStrictEqual(mile);
	});
});

describe('session_logs.splits', () => {
	it('a row stores splits as JSON text and reads back the same record (rules out a lost null or a comma-joined string)', () => {
		const row = toSessionRow(mile, '2026-12-23T15:01:00.000Z');
		expect(row.splits).toBe('[91,null,90,84]');
		expect(toSessionRecord(row)).toStrictEqual(mile);
	});

	it('a record without splits stores NULL and reads back without a splits key (rules out "[]" or "null" text)', () => {
		const row = toSessionRow(withoutSplits, '2026-12-23T15:01:00.000Z');
		expect(row.splits).toBeNull();
		expect(toSessionRecord(row)).toStrictEqual(withoutSplits);
	});

	it('splits survive a round trip through a migrated database, and a newer revision replaces them (rules out the column left out of the upsert)', async () => {
		const db = await openDb(':memory:');
		await migrateDb(db);
		await upsertSessionRecords(db, [mile], '2026-12-23T15:01:00.000Z');
		expect(await allSessionRecords(db)).toStrictEqual([mile]);
		const fixed = { ...mile, splits: [91, 93, 90, 84], revision: 2 };
		await upsertSessionRecords(db, [fixed], '2026-12-23T15:05:00.000Z');
		expect(await allSessionRecords(db)).toStrictEqual([fixed]);
	});

	it('migration 0005 adds a nullable splits column and keeps a row written before it unchanged, with no splits (rules out a default or a rewrite)', async () => {
		const db = await openDb(':memory:');
		const before = bundledMigrations.findIndex((m) => m.tag.startsWith('0005_'));
		expect(before).toBeGreaterThan(0);
		await migrateDb(db, bundledMigrations.slice(0, before));
		await db.run(
			`insert into session_logs (id, session_id, session_date, rpe, run_distance_mi, run_seconds, note, logged_at, device_id, revision, received_at) values ('019b2a00-0000-7000-8000-000000000002', 'evo5-w01-sat', '2026-12-05', 4, 5.5, 3270, 'easy', '2026-12-05T17:00:00.000Z', 'phone-1', 2, '2026-12-05T17:01:00.000Z')`
		);
		expect(await migrateDb(db)).toBe(bundledMigrations.length - before);
		const columns = await db.all<{ name: string; notnull: number; dflt_value: unknown }>(`pragma table_info(session_logs)`);
		expect(columns.find((c) => c.name === 'splits')).toMatchObject({ notnull: 0, dflt_value: null });
		expect(await allSessionRecords(db)).toStrictEqual([
			{
				kind: 'session',
				id: '019b2a00-0000-7000-8000-000000000002',
				sessionId: 'evo5-w01-sat',
				sessionDate: '2026-12-05',
				rpe: 4,
				run: { distanceMi: 5.5, seconds: 3270 },
				note: 'easy',
				loggedAt: '2026-12-05T17:00:00.000Z',
				deviceId: 'phone-1',
				revision: 2
			}
		]);
	});
});
