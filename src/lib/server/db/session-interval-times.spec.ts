import { describe, expect, it } from 'vitest';
import { SessionRecord, SyncRequest } from '#lib/domain/log.ts';
import { openDb } from './client.ts';
import { bundledMigrations, migrateDb } from './migrate.ts';
import { allSessionRecords, toSessionRow, upsertSessionRecords } from './session-logs.ts';

const timed: SessionRecord = {
	kind: 'session',
	id: '019b7000-0000-7000-8000-000000000021',
	sessionId: 'evo5-w05-wed',
	sessionDate: '2026-12-30',
	rpe: 8,
	run: { distanceMi: 1.7, seconds: 1020 },
	intervalTimes: [{ blockIndex: 1, prescriptionIndex: 0, seconds: [251, null, 255, 250] }],
	loggedAt: '2026-12-30T17:00:00.000Z',
	deviceId: 'phone-1',
	revision: 1
};
const { intervalTimes: _, ...before } = timed;

describe('claim 2: interval times on the session record', () => {
	it('a sync request keeps them, blank round included, and a record from before the change parses without the key (rules out the union stripping the field, or a required one)', () => {
		expect(SyncRequest.parse({ records: [timed, before] }).records).toStrictEqual([timed, before]);
	});

	it.each([
		['a round as clock text', ['4:10', null]],
		['a fraction of a second', [250.5]],
		['zero seconds', [0]],
		['every round blank', [null, null]],
		['no rounds', []]
	])('refuses %s (rules out storing what no screen can show)', (_what, seconds) => {
		expect(SessionRecord.safeParse({ ...timed, intervalTimes: [{ blockIndex: 1, prescriptionIndex: 0, seconds }] }).success).toBe(false);
	});

	it('they come back from a migrated database, a newer revision replaces them, and one without them clears them (rules out a column left out of the insert or the upsert)', async () => {
		const db = await openDb(':memory:');
		await migrateDb(db);
		await upsertSessionRecords(db, [timed], '2026-12-30T17:01:00.000Z');
		expect(await allSessionRecords(db)).toStrictEqual([timed]);
		const fixed = { ...timed, intervalTimes: [{ blockIndex: 1, prescriptionIndex: 0, seconds: [251, 252, 255, 250] }], revision: 2 };
		await upsertSessionRecords(db, [fixed], '2026-12-30T17:02:00.000Z');
		expect(await allSessionRecords(db)).toStrictEqual([fixed]);
		await upsertSessionRecords(db, [{ ...before, revision: 3 }], '2026-12-30T17:03:00.000Z');
		expect(await allSessionRecords(db)).toStrictEqual([{ ...before, revision: 3 }]);
		expect(toSessionRow(before, '2026-12-30T17:03:00.000Z').intervalTimes).toBeNull();
	});

	it('a row written before migration 0010 reads back unchanged after it (rules out a default, a NOT NULL column or a rewrite)', async () => {
		const db = await openDb(':memory:');
		const at = bundledMigrations.findIndex((m) => m.tag.startsWith('0010_'));
		expect(at).toBeGreaterThan(0);
		await migrateDb(db, bundledMigrations.slice(0, at));
		await db.run(
			`insert into session_logs (id, session_id, session_date, rpe, run_distance_mi, run_seconds, logged_at, device_id, revision, received_at) values ('${before.id}', 'evo5-w05-wed', '2026-12-30', 8, 1.7, 1020, '2026-12-30T17:00:00.000Z', 'phone-1', 1, '2026-12-30T17:01:00.000Z')`
		);
		await migrateDb(db);
		expect(await allSessionRecords(db)).toStrictEqual([before]);
	});
});
