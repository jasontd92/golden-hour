import { describe, expect, it } from 'vitest';
import { SessionRecord, SyncRequest } from '#lib/domain/log.ts';
import { openDb } from './client.ts';
import { bundledMigrations, migrateDb } from './migrate.ts';
import { allSessionRecords, toSessionRecord, toSessionRow, upsertSessionRecords } from './session-logs.ts';

// why: week 13 Saturday (evo5-w13-sat): the 400 is block 0 prescription 9, Grace is block 1 prescription 0
const graceDay: SessionRecord = {
	kind: 'session',
	id: '019c9e00-0000-7000-8000-000000000027',
	sessionId: 'evo5-w13-sat',
	sessionDate: '2027-02-27',
	rpe: 9,
	score: { blockIndex: 0, prescriptionIndex: 9, type: 'time', value: 72 },
	otherScores: [{ blockIndex: 1, prescriptionIndex: 0, type: 'time', value: 312 }],
	splits: [35],
	loggedAt: '2027-02-27T10:00:00.000-07:00',
	deviceId: 'phone-1',
	revision: 1
};
const { otherScores: _, ...onlyFirst } = graceDay;

describe('claim: the domain schema keeps a second score in otherScores', () => {
	it('a session record with otherScores parses unchanged, and one without has no otherScores key (rules out a required field breaking older logs)', () => {
		expect(SessionRecord.parse(graceDay)).toStrictEqual(graceDay);
		expect(SessionRecord.parse(onlyFirst)).not.toHaveProperty('otherScores');
	});

	it('a sync request keeps otherScores on a session record (rules out the union stripping Grace)', () => {
		const [record] = SyncRequest.parse({ records: [graceDay] }).records;
		expect(record).toStrictEqual(graceDay);
	});
});

describe('claim: otherScores syncs through the nullable session_logs.other_scores JSON column', () => {
	it('a row stores otherScores as JSON text and reads back the same record (rules out Grace dropped on the server)', () => {
		const row = toSessionRow(graceDay, '2027-02-27T17:01:00.000Z');
		expect(JSON.parse(String(row.otherScores))).toEqual(graceDay.otherScores);
		expect(toSessionRecord(row)).toStrictEqual(graceDay);
	});

	it('a record without otherScores stores NULL and reads back without the key (rules out "[]" or "null" text on every session)', () => {
		const row = toSessionRow(onlyFirst, '2027-02-27T17:01:00.000Z');
		expect(row.otherScores).toBeNull();
		expect(toSessionRecord(row)).toStrictEqual(onlyFirst);
	});

	it('both scores survive a migrated database, and a newer revision replaces Grace (rules out the column left out of the upsert)', async () => {
		const db = await openDb(':memory:');
		await migrateDb(db);
		await upsertSessionRecords(db, [graceDay], '2027-02-27T17:01:00.000Z');
		expect(await allSessionRecords(db)).toStrictEqual([graceDay]);
		const capped: SessionRecord = { ...graceDay, otherScores: [{ blockIndex: 1, prescriptionIndex: 0, type: 'reps', value: 87 }], revision: 2 };
		await upsertSessionRecords(db, [capped], '2027-02-27T17:05:00.000Z');
		expect(await allSessionRecords(db)).toStrictEqual([capped]);
	});

	it('migration 0006 adds a nullable other_scores column and keeps a row written before it unchanged, with no otherScores (rules out a default or a rewrite)', async () => {
		const db = await openDb(':memory:');
		const before = bundledMigrations.findIndex((m) => m.tag.startsWith('0006_'));
		expect(before).toBeGreaterThan(0);
		await migrateDb(db, bundledMigrations.slice(0, before));
		await db.run(
			`insert into session_logs (id, session_id, session_date, rpe, score_block_index, score_prescription_index, score_type, score_value, logged_at, device_id, revision, received_at) values ('019b2a00-0000-7000-8000-000000000007', 'evo5-w02-mon', '2026-12-07', 9, 2, 0, 'time', 283, '2026-12-07T17:00:00.000Z', 'phone-1', 1, '2026-12-07T17:01:00.000Z')`
		);
		expect(await migrateDb(db)).toBe(bundledMigrations.length - before);
		const columns = await db.all<{ name: string; notnull: number; dflt_value: unknown }>(`pragma table_info(session_logs)`);
		expect(columns.find((c) => c.name === 'other_scores')).toMatchObject({ notnull: 0, dflt_value: null });
		expect(await allSessionRecords(db)).toStrictEqual([
			{
				kind: 'session',
				id: '019b2a00-0000-7000-8000-000000000007',
				sessionId: 'evo5-w02-mon',
				sessionDate: '2026-12-07',
				rpe: 9,
				score: { blockIndex: 2, prescriptionIndex: 0, type: 'time', value: 283 },
				loggedAt: '2026-12-07T17:00:00.000Z',
				deviceId: 'phone-1',
				revision: 1
			}
		]);
	});
});
