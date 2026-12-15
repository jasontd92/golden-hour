import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { servedSession } from './served-plan.ts';
import { e2eSyncToken } from './sync-env.ts';

// why: this spec is about the pull itself, so it sees the whole shared server, not only what its own context pushed
test.use({ serverState: 'shared' });

// why: a v7 id the server accepts, unique per run so the record is this test's alone
const v7 = () => {
	const hex = crypto.randomUUID().replace(/-/g, '');
	const time = Date.now().toString(16).padStart(12, '0');
	const id = `${time}7${hex.slice(13)}`;
	return `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${'89ab'[parseInt(id[16]!, 16) % 4]}${id.slice(17, 20)}-${id.slice(20, 32)}`;
};

// why: a real served day with a set block, so the pushed set names a block and movement the plan has
const day = servedSession('a session with a movement in its first block', (s) => s.blocks[0]?.prescriptions.some((p) => 'movement' in p) === true);
const prescriptionIndex = day.blocks[0]!.prescriptions.findIndex((p) => 'movement' in p);
const prescription = day.blocks[0]!.prescriptions[prescriptionIndex] as { movement: string };

interface Stored {
	id: string;
	pending: 0 | 1;
	record: Record<string, unknown>;
}

const localRecords = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<Stored[]>((resolve, reject) => {
				// why: the app now opens its store on first use, so this read can come first; open at the app's version and make the store as the app would (seed-log.ts), never a store-less database that hangs this read and the app's own open
				const open = indexedDB.open('golden-hour-log', 1);
				open.onupgradeneeded = () => open.result.createObjectStore('records', { keyPath: 'id' }).createIndex('pending', 'pending');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const all = open.result.transaction('records').objectStore('records').getAll();
					all.onerror = () => reject(all.error);
					all.onsuccess = () => {
						open.result.close();
						resolve(all.result as Stored[]);
					};
				};
			})
	);

test('a set and a session another device pushed are pulled into this device once its token is saved, stored as synced, and the day reads Review (rules out a pull of time off and activities only, a merge that drops sets or sessions, or pulled records queued to push back)', async ({ page, request }) => {
	const set = {
		id: v7(),
		sessionId: day.id,
		sessionDate: day.date,
		blockIndex: 0,
		prescriptionIndex,
		setIndex: 0,
		movement: prescription.movement,
		load: 135,
		reps: 5,
		loggedAt: `${day.date}T17:00:00.000-07:00`,
		deviceId: 'other-device',
		revision: 1
	};
	const session = {
		kind: 'session',
		id: v7(),
		sessionId: day.id,
		sessionDate: day.date,
		rpe: 7,
		loggedAt: `${day.date}T17:30:00.000-07:00`,
		deviceId: 'other-device',
		revision: 1
	};
	const pushed = await request.post('/api/sync', { headers: { authorization: `Bearer ${e2eSyncToken}` }, data: { records: [set, session] } });
	expect(pushed.status()).toBe(200);

	await openOn(page, day.date, '/sync');
	expect((await localRecords(page)).filter((r) => r.id === set.id || r.id === session.id)).toEqual([]);
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();

	await expect
		.poll(async () =>
			(await localRecords(page))
				.filter((r) => r.id === set.id || r.id === session.id)
				.map((r) => [r.id, r.pending, r.record['deviceId'], r.record['reps'] ?? r.record['rpe']])
				.toSorted()
		)
		.toEqual([
			[set.id, 0, 'other-device', 5],
			[session.id, 0, 'other-device', 7]
		].toSorted());
	await expect(page.getByText('0 entries waiting to sync')).toBeVisible();

	await page.goto('/');
	await expect(page.getByRole('link', { name: 'Review', exact: true })).toHaveAttribute('href', `/log/${day.date}`);
});

// why: the sync client and the local store now load on first use, not with the first screen; every other spec saves the token mid-test, so none proves the pull still runs when the app is simply opened with a token already saved
test('a device that already holds a token pulls on a fresh open: a session another device pushed reads Review on Today without visiting Sync (rules out the lazily loaded sync client never starting at launch)', async ({ page, request }) => {
	const session = { kind: 'session', id: v7(), sessionId: day.id, sessionDate: day.date, rpe: 6, loggedAt: `${day.date}T17:30:00.000-07:00`, deviceId: 'other-device', revision: 1 };
	const pushed = await request.post('/api/sync', { headers: { authorization: `Bearer ${e2eSyncToken}` }, data: { records: [session] } });
	expect(pushed.status()).toBe(200);

	await page.addInitScript((token) => localStorage.setItem('golden-hour.sync-token', token), e2eSyncToken);
	await openOn(page, day.date);
	await expect(page.getByRole('link', { name: 'Review', exact: true })).toHaveAttribute('href', `/log/${day.date}`);
	await expect.poll(async () => (await localRecords(page)).filter((r) => r.id === session.id).map((r) => r.pending)).toEqual([0]);
});
