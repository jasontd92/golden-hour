import { describe, expect, it } from 'vitest';
import { SessionLog, SessionRecord, SyncRequest } from '#lib/domain/log.ts';
import { openDb } from './client.ts';
import { bundledMigrations, migrateDb } from './migrate.ts';
import { allSessionRecords, toSessionRecord, toSessionRow, upsertSessionRecords } from './session-logs.ts';

// why: the metcon timer's round times and Fight Gone Bad's reps per station are saved with the session and synced, as splits are
const amrap: SessionRecord = {
	kind: 'session',
	id: '019b4c00-0000-7000-8000-000000000011',
	sessionId: 'evo5-w03-wed',
	sessionDate: '2026-12-16',
	rpe: 8,
	score: { blockIndex: 2, prescriptionIndex: 0, type: 'rounds_reps', value: 2 },
	roundTimes: { blockIndex: 2, prescriptionIndex: 0, seconds: [250, 260] },
	loggedAt: '2026-12-16T08:00:00.000-07:00',
	deviceId: 'phone-1',
	revision: 1
};
const fightGoneBad: SessionRecord = {
	kind: 'session',
	id: '019b4c00-0000-7000-8000-000000000012',
	sessionId: 'evo5-w11-mon',
	sessionDate: '2027-02-08',
	rpe: 9,
	stationReps: {
		blockIndex: 2,
		prescriptionIndex: 0,
		reps: [
			[20, 18, null, 15, 12],
			[18, 16, 14, 13, 11],
			[null, null, null, null, null]
		]
	},
	loggedAt: '2027-02-08T08:00:00.000-07:00',
	deviceId: 'phone-1',
	revision: 1
};
const { roundTimes: _, ...withoutRoundTimes } = amrap;
const { stationReps: __, ...withoutStationReps } = fightGoneBad;
const logFields = <T extends SessionRecord>({ revision: _r, ...rest }: T) => rest;

describe('the domain schema for round times and station reps', () => {
	it('a session log takes roundTimes as { blockIndex, prescriptionIndex, seconds } and stationReps as reps[round][station] with null for a blank (rules out a flat list without the prescription, or blanks dropped so stations shift)', () => {
		expect(SessionLog.parse(logFields(amrap)).roundTimes).toEqual({ blockIndex: 2, prescriptionIndex: 0, seconds: [250, 260] });
		expect(SessionLog.parse(logFields(fightGoneBad)).stationReps?.reps[0]).toEqual([20, 18, null, 15, 12]);
		expect(SessionRecord.parse(fightGoneBad)).toStrictEqual(fightGoneBad);
	});

	it('an old log with neither field still parses, with no roundTimes or stationReps key (rules out a required field breaking stored logs)', () => {
		const old = SessionRecord.parse(withoutRoundTimes);
		expect(old).not.toHaveProperty('roundTimes');
		expect(old).not.toHaveProperty('stationReps');
		expect(SessionRecord.parse(withoutStationReps)).not.toHaveProperty('stationReps');
	});

	it.each([
		['seconds as clock strings', { blockIndex: 2, prescriptionIndex: 0, seconds: ['4:10'] }],
		['fractional seconds', { blockIndex: 2, prescriptionIndex: 0, seconds: [250.5] }],
		['negative seconds', { blockIndex: 2, prescriptionIndex: 0, seconds: [-1] }],
		['no rounds at all', { blockIndex: 2, prescriptionIndex: 0, seconds: [] }],
		['no prescription', { seconds: [250] }]
	])('refuses roundTimes with %s (rules out storing what "no rounds tapped means no key" forbids, or a time the saved line cannot show)', (_, roundTimes) => {
		expect(SessionRecord.safeParse({ ...amrap, roundTimes }).success).toBe(false);
	});

	it.each([
		['every field blank', [[null, null], [null, null]]],
		['reps as text', [['20', 18]]],
		['fractional reps', [[20.5]]],
		['negative reps', [[-3]]]
	])('refuses stationReps with %s (rules out storing an all-blank grid instead of no key, or a non-number count)', (_, reps) => {
		expect(SessionRecord.safeParse({ ...fightGoneBad, stationReps: { blockIndex: 2, prescriptionIndex: 0, reps } }).success).toBe(false);
	});

	it('a sync request keeps both fields on a session record (rules out the record union stripping them)', () => {
		const [timed, stations] = SyncRequest.parse({ records: [amrap, fightGoneBad] }).records;
		expect(timed).toStrictEqual(amrap);
		expect(stations).toStrictEqual(fightGoneBad);
	});
});

describe('session_logs.round_times and session_logs.station_reps', () => {
	it('a row stores each as JSON text and reads back the same record (rules out a lost null station, or a comma-joined string)', () => {
		const timedRow = toSessionRow(amrap, '2026-12-16T15:01:00.000Z');
		expect(JSON.parse(String(timedRow.roundTimes))).toEqual(amrap.roundTimes);
		expect(timedRow.stationReps).toBeNull();
		expect(toSessionRecord(timedRow)).toStrictEqual(amrap);

		const stationRow = toSessionRow(fightGoneBad, '2027-02-08T15:01:00.000Z');
		expect(JSON.parse(String(stationRow.stationReps))).toEqual(fightGoneBad.stationReps);
		expect(stationRow.roundTimes).toBeNull();
		expect(toSessionRecord(stationRow)).toStrictEqual(fightGoneBad);
	});

	it('a record without them stores NULL in both columns and reads back without either key (rules out "[]", "{}" or "null" text)', () => {
		const row = toSessionRow(withoutRoundTimes, '2026-12-16T15:01:00.000Z');
		expect(row.roundTimes).toBeNull();
		expect(row.stationReps).toBeNull();
		expect(toSessionRecord(row)).toStrictEqual(withoutRoundTimes);
	});

	it('both survive a round trip through a migrated database, and a newer revision replaces them (rules out a column left out of the insert or the upsert)', async () => {
		const db = await openDb(':memory:');
		await migrateDb(db);
		await upsertSessionRecords(db, [amrap, fightGoneBad], '2027-02-08T15:01:00.000Z');
		expect(await allSessionRecords(db)).toStrictEqual([amrap, fightGoneBad]);
		const fixedTimes = { ...amrap, roundTimes: { blockIndex: 2, prescriptionIndex: 0, seconds: [250, 255, 240] }, revision: 2 };
		const fixedReps = { ...fightGoneBad, stationReps: { blockIndex: 2, prescriptionIndex: 0, reps: [[21, 18, 17, 15, 12]] }, revision: 2 };
		await upsertSessionRecords(db, [fixedTimes, fixedReps], '2027-02-08T15:05:00.000Z');
		expect(await allSessionRecords(db)).toStrictEqual([fixedTimes, fixedReps]);
	});

	it('migration 0008 adds nullable round_times and station_reps columns and keeps a row written before it unchanged, with neither key (rules out a default, a NOT NULL column, or a rewrite)', async () => {
		const db = await openDb(':memory:');
		const before = bundledMigrations.findIndex((m) => m.tag.startsWith('0008_'));
		expect(before).toBeGreaterThan(0);
		await migrateDb(db, bundledMigrations.slice(0, before));
		await db.run(
			`insert into session_logs (id, session_id, session_date, rpe, splits, note, logged_at, device_id, revision, received_at) values ('019b2a00-0000-7000-8000-000000000013', 'evo5-w04-wed', '2026-12-23', 9, '[91,null,90,84]', 'windy', '2026-12-23T17:00:00.000Z', 'phone-1', 1, '2026-12-23T17:01:00.000Z')`
		);
		expect(await migrateDb(db)).toBe(bundledMigrations.length - before);
		const columns = await db.all<{ name: string; type: string; notnull: number; dflt_value: unknown }>(`pragma table_info(session_logs)`);
		for (const name of ['round_times', 'station_reps']) expect(columns.find((c) => c.name === name), name).toMatchObject({ type: 'TEXT', notnull: 0, dflt_value: null });
		expect(await allSessionRecords(db)).toStrictEqual([
			{
				kind: 'session',
				id: '019b2a00-0000-7000-8000-000000000013',
				sessionId: 'evo5-w04-wed',
				sessionDate: '2026-12-23',
				rpe: 9,
				splits: [91, null, 90, 84],
				note: 'windy',
				loggedAt: '2026-12-23T17:00:00.000Z',
				deviceId: 'phone-1',
				revision: 1
			}
		]);
	});
});
