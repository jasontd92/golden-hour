import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { AwayRecord } from '#lib/domain/away.ts';
import { openLogStore } from './store.ts';
import { pullRecords, syncOutbox } from './sync.ts';
import { newAway } from './entry.ts';

let n = 0;
const fresh = () => openLogStore(`away-store-spec-${n++}`);

describe('claim 5: a stay set on this device waits to push, and its change and remove push too', () => {
	it('saving a stay queues it for /api/sync; Change and Remove queue new revisions (rules out stays kept on the device only)', async () => {
		const store = await fresh();
		const saved = await store.saveAway(newAway({ from: '2026-12-16', to: '2026-12-16', place: 'hotel' }, 'phone'));
		expect(saved).toMatchObject({ kind: 'away', place: 'hotel', revision: 1 });

		const sent: unknown[][] = [];
		const send = async ({ records }: { records: { id: string }[] }) => {
			sent.push(records);
			return Response.json({ accepted: records.map((r) => r.id) });
		};
		expect(await syncOutbox(store, send)).toEqual({ kind: 'synced', count: 1 });
		expect(sent[0]).toEqual([saved]);

		await store.changeAway(saved.id, { to: '2026-12-18' });
		expect(await store.pending(10)).toEqual([{ ...saved, to: '2026-12-18', revision: 2 }]);
		expect((await store.days()).away).toEqual([{ ...saved, to: '2026-12-18', revision: 2 }]);

		await store.undo(saved.id, new Date('2026-12-14T16:00:00.000Z'));
		expect(await store.pending(10)).toEqual([{ ...saved, to: '2026-12-18', revision: 3, deletedAt: '2026-12-14T16:00:00.000Z' }]);
		expect((await store.days()).away).toEqual([]);
		store.close();
	});
});

describe('claim 5: another device merges pulled stays by revision', () => {
	const hotel: AwayRecord = {
		kind: 'away',
		id: '01938a5e-0000-7000-8000-000000000811',
		from: '2026-12-16',
		to: '2026-12-18',
		place: 'hotel',
		loggedAt: '2026-12-14T08:00:00.000-07:00',
		deviceId: 'phone',
		revision: 1
	};

	it('a pulled stay is stored on the desktop as synced, not queued to push back (rules out a client that drops away records)', async () => {
		const store = await fresh();
		expect(await pullRecords(store, async () => Response.json({ records: [hotel] }))).toBe(1);
		expect((await store.days()).away).toEqual([hotel]);
		expect(await store.pendingCount()).toBe(0);
		store.close();
	});

	it('a later pull with the change replaces it, and one with the remove clears it (rules out the first copy sticking)', async () => {
		const store = await fresh();
		await pullRecords(store, async () => Response.json({ records: [hotel] }));
		const changed = { ...hotel, place: 'globo' as const, revision: 2 };
		await pullRecords(store, async () => Response.json({ records: [changed] }));
		expect((await store.days()).away).toEqual([changed]);
		await pullRecords(store, async () => Response.json({ records: [hotel] }));
		expect((await store.days()).away).toEqual([changed]);
		await pullRecords(store, async () => Response.json({ records: [{ ...changed, revision: 3, deletedAt: '2026-12-14T09:00:00.000-07:00' }] }));
		expect((await store.days()).away).toEqual([]);
		store.close();
	});
});
