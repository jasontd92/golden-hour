import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { AwayRecord } from '#lib/domain/away.ts';
import { PullResponse } from '#lib/domain/log.ts';
import { openDb } from './db/client.ts';
import { bundledMigrations, migrateDb } from './db/migrate.ts';
import { handlePull, handleSync } from './sync.ts';

const token = 't';
const auth = { authorization: `Bearer ${token}` };

// why: a three-night hotel stay the phone set for Dec 16-18
const hotel: AwayRecord = {
	kind: 'away',
	id: '01938a5e-0000-7000-8000-000000000801',
	from: '2026-12-16',
	to: '2026-12-18',
	place: 'hotel',
	loggedAt: '2026-12-14T08:00:00.000-07:00',
	deviceId: 'phone',
	revision: 1
};

async function ready() {
	const db = await openDb(':memory:');
	await migrateDb(db);
	return { db, deps: { token, database: async () => ({ status: 'ready' as const, db }) } };
}

const push = (deps: Awaited<ReturnType<typeof ready>>['deps'], records: unknown[]) =>
	handleSync(new Request('http://app.test/api/sync', { method: 'POST', headers: auth, body: JSON.stringify({ records }) }), deps);

async function pulledAway(deps: Awaited<ReturnType<typeof ready>>['deps']) {
	const pulled = await handlePull(new Request('http://app.test/api/sync/records', { headers: auth }), deps);
	expect(pulled.status).toBe(200);
	return PullResponse.parse(await pulled.json()).records.filter((r) => 'kind' in r && r.kind === 'away');
}

describe('claim 5: migration 0007 adds the away table', () => {
	it('the bundled migrations include 0007_away and create an away table (rules out a schema change shipped with no migration)', async () => {
		expect(bundledMigrations.map((m) => m.tag)).toContain('0007_away');
		const { db } = await ready();
		expect(await db.all(sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'away'`)).toEqual([{ name: 'away' }]);
	});
});

describe('claim 5: stays sync like time off', () => {
	it('a stay pushed to /api/sync is accepted, stored and comes back on the pull unchanged (rules out the server dropping away records)', async () => {
		const { db, deps } = await ready();
		const pushed = await push(deps, [hotel]);
		expect(pushed.status).toBe(200);
		expect(await pushed.json()).toEqual({ accepted: [hotel.id] });
		expect(await db.all(sql`SELECT place, from_date, to_date FROM away`)).toEqual([{ place: 'hotel', from_date: '2026-12-16', to_date: '2026-12-18' }]);
		expect(await pulledAway(deps)).toEqual([hotel]);
	});

	it('a change (revision 2) replaces the stay, and an older revision arriving later does not undo it (rules out last-write-wins by arrival)', async () => {
		const { deps } = await ready();
		const changed = { ...hotel, place: 'globo' as const, to: '2026-12-20', revision: 2 };
		await push(deps, [hotel]);
		await push(deps, [changed]);
		await push(deps, [hotel]);
		expect(await pulledAway(deps)).toEqual([changed]);
	});

	it('a remove (a tombstone at a higher revision) wins and is returned so other devices drop the stay (rules out a remove that never leaves the phone)', async () => {
		const { deps } = await ready();
		const removed = { ...hotel, revision: 2, deletedAt: '2026-12-14T09:00:00.000-07:00' };
		await push(deps, [hotel]);
		await push(deps, [removed]);
		await push(deps, [hotel]);
		expect(await pulledAway(deps)).toEqual([removed]);
	});

	it('a stay that ends before it starts is refused by the server (rules out storing an inverted range)', async () => {
		const { deps } = await ready();
		const pushed = await push(deps, [{ ...hotel, from: '2026-12-18', to: '2026-12-16' }]);
		expect(pushed.status).toBe(400);
		expect(await pulledAway(deps)).toEqual([]);
	});
});
