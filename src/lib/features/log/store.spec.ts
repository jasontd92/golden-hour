import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { LogEntry, SessionLog } from '#lib/domain/log.ts';
import { openLogStore } from './store.ts';

const entry: LogEntry = {
	id: '019a8f3e-7c2b-7d41-9a6e-3f2b1c0d4e5f',
	sessionDate: '2026-12-07',
	blockIndex: 1,
	prescriptionIndex: 0,
	setIndex: 0,
	movement: 'back_squat',
	load: 225,
	reps: 5,
	loggedAt: '2026-12-07T17:42:10.120-07:00',
	deviceId: 'phone-1'
};

const session: SessionLog = {
	kind: 'session',
	id: '019a8f3e-7c2b-7d41-9a6e-3f2b1c0d4e60',
	sessionDate: '2026-12-08',
	rpe: 4,
	loggedAt: '2026-12-08T07:10:00.000-07:00',
	deviceId: 'phone-1'
};

let n = 0;
const fresh = () => openLogStore(`store-spec-${n++}`);

describe('openLogStore', () => {
	it('keeps entries pending until the server acknowledges the revision that was sent', async () => {
		const store = await fresh();
		const saved = await store.save(entry);
		expect(saved).toEqual({ ...entry, revision: 1 });
		await store.amend(entry.id, { rpe: 8 });
		expect(await store.acknowledge([saved], [entry.id])).toBe(0);
		const [latest] = await store.pending(10);
		expect(latest).toEqual({ ...entry, rpe: 8, revision: 2 });
		expect(await store.acknowledge([latest!], [])).toBe(0);
		expect(await store.acknowledge([latest!], [entry.id])).toBe(1);
		expect(await store.pendingCount()).toBe(0);
	});

	it('keeps a session id through save, amend and undo, and adds none to an old record', async () => {
		const store = await fresh();
		const named = { ...entry, sessionId: 'evo5-w02-mon' };
		await store.save(named);
		await store.save({ ...entry, id: '019a8f3e-7c2b-7d41-9a6e-3f2b1c0d4e62' });
		await store.amend(entry.id, { rpe: 8 });
		const saved = await store.pending(10);
		expect(saved.find((r) => r.id === entry.id)).toEqual({ ...named, rpe: 8, revision: 2 });
		expect(saved.find((r) => r.id !== entry.id)).not.toHaveProperty('sessionId');
		expect(await store.saveSession({ ...session, sessionId: 'evo5-w02-tue' })).toEqual({ ...session, sessionId: 'evo5-w02-tue', revision: 1 });
	});

	it('undo writes a pending tombstone instead of deleting', async () => {
		const store = await fresh();
		await store.save(entry);
		await store.undo(entry.id, new Date('2026-12-08T00:45:00.000Z'));
		expect(await store.entries()).toEqual([]);
		expect(await store.pending(10)).toEqual([{ ...entry, revision: 2, deletedAt: '2026-12-08T00:45:00.000Z' }]);
		await expect(store.undo(entry.id)).rejects.toThrow(/undone/);
	});

	it('refuses invalid, duplicate and unknown entries', async () => {
		const store = await fresh();
		await expect(store.save({ ...entry, reps: -1 })).rejects.toThrow();
		await store.save(entry);
		await expect(store.save(entry)).rejects.toThrow();
		await expect(store.amend('019a8f3e-7c2b-7d41-9a6e-000000000000', { note: 'x' })).rejects.toThrow(/No log entry/);
		expect(await store.entries()).toHaveLength(1);
	});

	it('keeps session records in the same outbox, apart from the sets', async () => {
		const store = await fresh();
		await store.save(entry);
		const saved = await store.saveSession(session);
		expect(saved).toEqual({ ...session, revision: 1 });
		expect(await store.entries()).toEqual([{ ...entry, revision: 1 }]);
		expect([...(await store.sessions()).values()]).toEqual([saved]);
		expect(await store.pendingCount()).toBe(2);
		await expect(store.saveSession({ ...session, id: '019a8f3e-7c2b-7d41-9a6e-3f2b1c0d4e61', rpe: 7.5 })).rejects.toThrow();
		await expect(store.amend(session.id, { rpe: 6.5 })).rejects.toThrow();
		await store.undo(session.id, new Date('2026-12-08T15:00:00.000Z'));
		expect([...(await store.sessions()).values()]).toEqual([]);
		expect(await store.pending(10)).toContainEqual({ ...session, revision: 2, deletedAt: '2026-12-08T15:00:00.000Z' });
	});

	it('counts sent records still pending at the revision that was sent', async () => {
		const store = await fresh();
		const sent = [await store.save(entry), await store.saveSession(session)];
		expect(await store.stillPending(sent)).toBe(2);
		await store.undo(session.id);
		expect(await store.stillPending(sent)).toBe(1);
		await store.acknowledge(sent, [entry.id]);
		expect(await store.stillPending(sent)).toBe(0);
	});

	it('saving a session for a date that has one edits that record through the outbox', async () => {
		const store = await fresh();
		const first = await store.saveSession({ ...session, score: { blockIndex: 2, prescriptionIndex: 0, type: 'time', value: 245 }, note: 'paced it' });
		const again = { ...session, id: '019a8f3e-7c2b-7d41-9a6e-3f2b1c0d4e61', rpe: 8, loggedAt: '2026-12-08T19:00:00.000-07:00' };

		const pendingEdit = await store.saveSession(again);
		expect(pendingEdit).toEqual({ ...again, id: session.id, revision: 2 });
		expect(await store.pending(10)).toEqual([pendingEdit]);
		expect(await store.acknowledge([first], [session.id])).toBe(0);

		expect(await store.acknowledge([pendingEdit], [session.id])).toBe(1);
		const syncedEdit = await store.saveSession({ ...again, rpe: 9 });
		expect(syncedEdit).toMatchObject({ id: session.id, rpe: 9, revision: 3 });
		expect(await store.pending(10)).toEqual([syncedEdit]);
		expect(await store.sessions()).toEqual(new Map([[session.sessionDate, syncedEdit]]));
	});

	it('a session saved after an undo brings the undone record back', async () => {
		const store = await fresh();
		await store.saveSession(session);
		await store.undo(session.id, new Date('2026-12-08T15:00:00.000Z'));
		expect(await store.sessionOn(session.sessionDate)).toMatchObject({ id: session.id, deletedAt: '2026-12-08T15:00:00.000Z' });
		const back = await store.saveSession({ ...session, id: '019a8f3e-7c2b-7d41-9a6e-3f2b1c0d4e61', rpe: 5 });
		expect(back).toEqual({ ...session, rpe: 5, revision: 3 });
		expect(await store.pending(10)).toEqual([back]);
	});

	it('two tabs saving the same session at once still leave one record', async () => {
		const name = `store-spec-${n++}`;
		const [a, b] = [await openLogStore(name), await openLogStore(name)];
		await Promise.all([a.saveSession(session), b.saveSession({ ...session, id: '019a8f3e-7c2b-7d41-9a6e-3f2b1c0d4e61', rpe: 6 })]);
		expect([...(await a.sessions()).values()]).toEqual([{ ...session, rpe: 6, revision: 2 }]);
		expect(await a.pendingCount()).toBe(1);
		a.close();
		b.close();
	});
});
