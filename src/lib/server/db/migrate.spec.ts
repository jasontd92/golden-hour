import { readdirSync, readFileSync } from 'node:fs';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { describe, expect, it } from 'vitest';
import { openDb } from './client.ts';
import { logEntriesReadable } from './log-entries.ts';
import { bundledMigrations, migrateDb } from './migrate.ts';
import { allSessionRecords } from './session-logs.ts';

describe('bundledMigrations', () => {
	it('bundles every committed drizzle migration in journal order', () => {
		const onDisk = readdirSync('drizzle').filter((file) => file.endsWith('.sql')).sort();
		expect(bundledMigrations.map((m) => `${m.tag}.sql`)).toEqual(onDisk);
		for (const migration of bundledMigrations) expect(migration.sql).toBe(readFileSync(`drizzle/${migration.tag}.sql`, 'utf8'));
	});
});

describe('migrateDb', () => {
	it('applies once, then is a no-op', async () => {
		const db = await openDb(':memory:');
		expect(await migrateDb(db)).toBe(bundledMigrations.length);
		expect(await migrateDb(db)).toBe(0);
		expect(await logEntriesReadable(db)).toBe(true);
	});

	it('agrees with drizzle-kit\'s own migrator in both directions', async () => {
		const byDrizzle = await openDb(':memory:');
		await migrate(byDrizzle, { migrationsFolder: 'drizzle' });
		expect(await migrateDb(byDrizzle)).toBe(0);
		const byUs = await openDb(':memory:');
		await migrateDb(byUs);
		await expect(migrate(byUs, { migrationsFolder: 'drizzle' })).resolves.toBeUndefined();
		const hashes = (db: typeof byUs) => db.all(`select hash, created_at from __drizzle_migrations`);
		expect(await hashes(byUs)).toEqual(await hashes(byDrizzle));
	});

	it('adding run columns keeps a session row written before them, unchanged and readable (rules out a rewrite or a null run)', async () => {
		const db = await openDb(':memory:');
		const beforeRuns = bundledMigrations.findIndex((migration) => migration.tag === '0004_session_run');
		expect(beforeRuns).toBeGreaterThan(0);
		await migrateDb(db, bundledMigrations.slice(0, beforeRuns));
		await db.run(
			`insert into session_logs (id, session_id, session_date, rpe, note, logged_at, device_id, revision, received_at) values ('019b2a00-0000-7000-8000-000000000001', 'evo5-w01-sat', '2026-12-05', 4, 'easy', '2026-12-05T17:00:00.000Z', 'phone-1', 2, '2026-12-05T17:01:00.000Z')`
		);
		expect(await migrateDb(db)).toBe(bundledMigrations.length - beforeRuns);
		expect(await allSessionRecords(db)).toStrictEqual([
			{ kind: 'session', id: '019b2a00-0000-7000-8000-000000000001', sessionId: 'evo5-w01-sat', sessionDate: '2026-12-05', rpe: 4, note: 'easy', loggedAt: '2026-12-05T17:00:00.000Z', deviceId: 'phone-1', revision: 2 }
		]);
	});
});
