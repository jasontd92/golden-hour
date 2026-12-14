import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { LogRecord, SessionRecord } from '#lib/domain/log.ts';
import { openLogStore } from './store.ts';
import { pullRecords } from './sync.ts';

// why: what another device's pull returns after the phone logged Fran and a CrossFit Total single
const fran: SessionRecord = {
	kind: 'session',
	id: '01938a5e-0000-7000-8000-000000000601',
	sessionId: 'evo5-w11-fri',
	sessionDate: '2027-02-12',
	rpe: 9,
	score: { blockIndex: 2, prescriptionIndex: 0, type: 'time', value: 270 },
	loggedAt: '2027-02-12T18:00:00.000-07:00',
	deviceId: 'phone',
	revision: 1
};

const squatSingle: LogRecord = {
	id: '01938a5e-0000-7000-8000-000000000602',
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

describe('claim 7: the client merges pulled sessions and sets', () => {
	it('a pull carrying a session and a set stores both on this device, not pending (rules out a client that rejects or drops session and set records)', async () => {
		const store = await openLogStore('sync-pull-spec-desktop');
		const merged = await pullRecords(store, async () => Response.json({ records: [fran, squatSingle] }));
		expect(merged).toBe(2);
		expect((await store.sessions()).get('2027-02-12')).toEqual(fran);
		expect(await store.entries()).toEqual([squatSingle]);
		expect(await store.pendingCount()).toBe(0);
		store.close();
	});
});
