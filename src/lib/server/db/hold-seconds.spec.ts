import { describe, expect, it } from 'vitest';
import { PullResponse, type LogRecord } from '#lib/domain/log.ts';
import { handlePull, handleSync } from '../sync.ts';
import { openDb } from './client.ts';
import { allLogRecords, toRow, upsertLogRecords } from './log-entries.ts';
import { bundledMigrations, migrateDb } from './migrate.ts';

const hold: LogRecord = {
	id: '019b4c00-0000-7000-8000-000000000021',
	sessionId: 'evo5-w04-thu',
	sessionDate: '2026-12-24',
	blockIndex: 4,
	prescriptionIndex: 0,
	setIndex: 0,
	movement: 'l_sit',
	reps: 1,
	seconds: 15,
	loggedAt: '2026-12-24T08:00:00.000-07:00',
	deviceId: 'phone-1',
	revision: 1
};
const { seconds: _, ...before } = hold;
const receivedAt = '2026-12-24T15:01:00.000Z';

describe('claim 5: the seconds of a hold survive the server', () => {
	it('a hold pushed from the phone comes back on pull with its seconds, and a set without them comes back without the key (rules out a column left out of the push or the pull, or seconds: null, which the phone would refuse)', async () => {
		const db = await openDb(':memory:');
		await migrateDb(db);
		const deps = { token: 't', database: async () => ({ status: 'ready' as const, db }) };
		const headers = { authorization: 'Bearer t' };
		const pullUp: LogRecord = { ...before, id: '019b4c00-0000-7000-8000-000000000022', blockIndex: 3, movement: 'pull_up', reps: 6 };
		const pushed = await handleSync(new Request('http://app.test/api/sync', { method: 'POST', headers, body: JSON.stringify({ records: [hold, pullUp] }) }), deps);
		expect(pushed.status).toBe(200);
		const pulled = await handlePull(new Request('http://app.test/api/sync/records', { headers }), deps);
		const { records } = PullResponse.parse(await pulled.json());
		expect(records.toSorted((a, b) => a.id.localeCompare(b.id))).toStrictEqual([hold, pullUp]);
	});

	it('a hold of 0 s is stored as 0, not NULL (rules out a falsy check)', () => {
		expect(toRow({ ...hold, seconds: 0 }, receivedAt).seconds).toBe(0);
		expect(toRow(before, receivedAt).seconds).toBeNull();
	});

	it('a later revision replaces the seconds (rules out the column left out of the upsert)', async () => {
		const db = await openDb(':memory:');
		await migrateDb(db);
		await upsertLogRecords(db, [hold], receivedAt);
		const corrected = { ...hold, seconds: 12, revision: 2 };
		await upsertLogRecords(db, [corrected], receivedAt);
		expect(await allLogRecords(db)).toStrictEqual([corrected]);
	});

	it('migration 0009 adds a nullable column, and a hold logged as 1 rep before it reads back unchanged, with no seconds (rules out a default of 0 or 1, or old rows that no longer parse)', async () => {
		const db = await openDb(':memory:');
		const at = bundledMigrations.findIndex((m) => m.tag.startsWith('0009_'));
		expect(at).toBeGreaterThan(0);
		await migrateDb(db, bundledMigrations.slice(0, at));
		await db.run(
			`insert into log_entries (id, session_id, session_date, block_index, prescription_index, set_index, movement, reps, logged_at, device_id, revision, received_at) values ('${before.id}', 'evo5-w04-thu', '2026-12-24', 4, 0, 0, 'l_sit', 1, '${before.loggedAt}', 'phone-1', 1, '${receivedAt}')`
		);
		expect(await migrateDb(db)).toBe(bundledMigrations.length - at);
		const columns = await db.all<{ name: string; notnull: number; dflt_value: unknown }>(`pragma table_info(log_entries)`);
		expect(columns.find((c) => c.name === 'seconds')).toMatchObject({ notnull: 0, dflt_value: null });
		expect(await allLogRecords(db)).toStrictEqual([before]);
	});
});
