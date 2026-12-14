import { describe, expect, it } from 'vitest';
import type { AnyRecord, LogRecord, SessionRecord } from '#lib/domain/log.ts';
import { PullResponse } from '#lib/domain/log.ts';
import type { TimeOffRecord } from '#lib/domain/time-off.ts';
import { openDb } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { handlePull, handleSync } from './sync.ts';

const token = 't';
const auth = { authorization: `Bearer ${token}` };

const fran: SessionRecord = {
	kind: 'session',
	id: '01938a5e-0000-7000-8000-000000000501',
	sessionId: 'evo5-w11-fri',
	sessionDate: '2027-02-12',
	rpe: 9,
	score: { blockIndex: 2, prescriptionIndex: 0, type: 'time', value: 270 },
	loggedAt: '2027-02-12T18:00:00.000-07:00',
	deviceId: 'phone',
	revision: 1
};

const squatSingle: LogRecord = {
	id: '01938a5e-0000-7000-8000-000000000502',
	sessionId: 'evo5-w12-mon',
	sessionDate: '2027-02-15',
	blockIndex: 1,
	prescriptionIndex: 11,
	setIndex: 0,
	movement: 'back_squat',
	load: 260,
	reps: 1,
	loggedAt: '2027-02-15T17:30:00.000-07:00',
	deviceId: 'phone',
	revision: 1
};

const sick: TimeOffRecord = {
	kind: 'timeOff',
	id: '01938a5e-0000-7000-8000-000000000503',
	from: '2027-01-04',
	reason: 'sick',
	loggedAt: '2027-01-04T08:00:00.000-07:00',
	deviceId: 'phone',
	revision: 1
};

async function ready() {
	const db = await openDb(':memory:');
	await migrateDb(db);
	return { token, database: async () => ({ status: 'ready' as const, db }) };
}

describe('claim 7: GET /api/sync/records returns sessions and sets as well as time off', () => {
	it('a session and a set pushed from the phone come back on pull, unchanged, beside time off (rules out a pull of time off and activities only)', async () => {
		const deps = await ready();
		const pushed = await handleSync(new Request('http://app.test/api/sync', { method: 'POST', headers: auth, body: JSON.stringify({ records: [fran, squatSingle, sick] }) }), deps);
		expect(pushed.status).toBe(200);

		const pulled = await handlePull(new Request('http://app.test/api/sync/records', { headers: auth }), deps);
		expect(pulled.status).toBe(200);
		const body = PullResponse.parse(await pulled.json());
		const byId = new Map<string, AnyRecord>(body.records.map((r) => [r.id, r]));
		expect(byId.get(fran.id)).toEqual(fran);
		expect(byId.get(squatSingle.id)).toEqual(squatSingle);
		expect(byId.get(sick.id)).toMatchObject({ kind: 'timeOff', reason: 'sick' });
		expect(body.records).toHaveLength(3);
	});

	it('still refuses a pull without the token (rules out opening the whole log to anyone)', async () => {
		const deps = await ready();
		const pulled = await handlePull(new Request('http://app.test/api/sync/records'), deps);
		expect(pulled.status).toBe(401);
	});
});
