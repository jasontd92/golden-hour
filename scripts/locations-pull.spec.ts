import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AwayRecord } from '#lib/domain/away.ts';
import { formatCalendar, syncCalendar } from './locations-pull.ts';

// why: the committed calendar as the head coach planned week 2 from it: three days with a choice of two places
const committed = readFileSync('head-coach/locations.json', 'utf8');

let n = 0;
const stay = (from: string, to: string, place: AwayRecord['place'], loggedAt: string, extra: Partial<AwayRecord> = {}): AwayRecord => ({
	kind: 'away',
	id: `01938a5e-0000-7000-8000-${String(950 + ++n).padStart(12, '0')}`,
	from,
	to,
	place,
	loggedAt,
	deviceId: 'phone',
	revision: 1,
	...extra
});

const tempCalendar = (contents = committed) => {
	const file = path.join(mkdtempSync(path.join(tmpdir(), 'locations-pull-')), 'locations.json');
	writeFileSync(file, contents);
	return file;
};

const serving = (records: unknown[]) => {
	const calls: { url: string; auth: string | null }[] = [];
	const fetcher = (async (url: string, init?: RequestInit) => {
		calls.push({ url, auth: new Headers(init?.headers).get('authorization') });
		return Response.json({ records });
	}) as typeof fetch;
	return { fetcher, calls };
};

const env = { SYNC_TOKEN: 's3cret', GOLDEN_HOUR_URL: 'https://app.test' };

describe('claim 7: the pull writes the app’s stays into the coach’s calendar', () => {
	it('the app wins on every date it covers, dates it does not cover keep the file’s entries including arrays, and a date set to home leaves the file (rules out overwriting the whole file, or ignoring the app on dates the file has)', async () => {
		const file = tempCalendar();
		const records = [
			stay('2026-12-10', '2026-12-10', 'home', '2026-12-07T08:00:00.000-07:00'),
			stay('2026-12-09', '2026-12-09', 'hotel', '2026-12-07T08:00:00.000-07:00'),
			stay('2026-12-16', '2026-12-18', 'rec', '2026-12-14T08:00:00.000-07:00')
		];
		const { fetcher, calls } = serving(records);
		expect(await syncCalendar(file, env, fetcher)).toEqual({ written: true });
		expect(calls).toEqual([{ url: 'https://app.test/api/sync/records', auth: 'Bearer s3cret' }]);
		expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
			'2026-12-08': ['globo', 'outdoor'],
			'2026-12-09': 'hotel',
			'2026-12-16': 'rec',
			'2026-12-17': 'rec',
			'2026-12-18': 'rec'
		});
	});

	it('a one-day Home logged inside a hotel run leaves that day out of the file (rules out the earliest stay winning)', async () => {
		const file = tempCalendar('{}\n');
		const { fetcher } = serving([
			stay('2026-12-17', '2026-12-17', 'home', '2026-12-14T09:00:00.000-07:00'),
			stay('2026-12-16', '2026-12-18', 'hotel', '2026-12-14T08:00:00.000-07:00')
		]);
		await syncCalendar(file, env, fetcher);
		expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ '2026-12-16': 'hotel', '2026-12-18': 'hotel' });
	});

	it('only stays reach the file, and a removed stay is ignored (rules out time off or a tombstone becoming a location)', async () => {
		const file = tempCalendar('{}\n');
		const { fetcher } = serving([
			{ kind: 'timeOff', id: '01938a5e-0000-7000-8000-000000000990', from: '2026-12-21', reason: 'travel', loggedAt: '2026-12-14T08:00:00.000-07:00', deviceId: 'phone', revision: 1 },
			stay('2026-12-22', '2026-12-22', 'hotel', '2026-12-14T08:00:00.000-07:00', { revision: 2, deletedAt: '2026-12-14T09:00:00.000-07:00' })
		]);
		await syncCalendar(file, env, fetcher);
		expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({});
	});

	it('output is stable formatted JSON: the committed file round-trips byte for byte, dates sorted, a pull with nothing new leaves it unchanged (rules out reformatting noise in every diff)', async () => {
		expect(formatCalendar(JSON.parse(committed))).toBe(committed);
		const file = tempCalendar();
		await syncCalendar(file, env, serving([]).fetcher);
		expect(readFileSync(file, 'utf8')).toBe(committed);
		const unsorted = tempCalendar('{"2026-12-20":"rec","2026-12-08":["globo","outdoor"]}');
		await syncCalendar(unsorted, env, serving([stay('2026-12-14', '2026-12-14', 'hotel', '2026-12-14T08:00:00.000-07:00')]).fetcher);
		expect(readFileSync(unsorted, 'utf8')).toBe('{\n\t"2026-12-08": ["globo", "outdoor"],\n\t"2026-12-14": "hotel",\n\t"2026-12-20": "rec"\n}\n');
		expect(formatCalendar({})).toBe('{}\n');
	});

	it('with no SYNC_TOKEN it writes nothing and says why (rules out silently writing an empty calendar)', async () => {
		const file = tempCalendar();
		const { fetcher, calls } = serving([stay('2026-12-16', '2026-12-16', 'hotel', '2026-12-14T08:00:00.000-07:00')]);
		const result = await syncCalendar(file, {}, fetcher);
		expect(result.written).toBe(false);
		expect(result.reason).toMatch(/SYNC_TOKEN/);
		expect(calls).toEqual([]);
		expect(readFileSync(file, 'utf8')).toBe(committed);
	});

	it('a failed pull throws and leaves the file alone (rules out treating a refused token as "no stays" and clearing the calendar)', async () => {
		const file = tempCalendar();
		const refused = (async () => new Response('unauthorized', { status: 401 })) as unknown as typeof fetch;
		await expect(syncCalendar(file, env, refused)).rejects.toThrow(/401/);
		expect(readFileSync(file, 'utf8')).toBe(committed);
	});
});

describe('claim 7: pnpm head-coach pulls before planning and stops if the pull fails', () => {
	it('with the app unreachable, head-coach exits non-zero before it ever runs claude or writes a week (rules out planning a trip at home on a stale calendar)', () => {
		const bin = mkdtempSync(path.join(tmpdir(), 'head-coach-bin-'));
		const marker = path.join(bin, 'claude-ran');
		writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\ntouch "${marker}"\nexit 1\n`);
		chmodSync(path.join(bin, 'claude'), 0o755);
		const out = mkdtempSync(path.join(tmpdir(), 'head-coach-out-'));
		const run = spawnSync(process.execPath, ['scripts/head-coach.ts', 'write', '--week', '3', '--out', out], {
			encoding: 'utf8',
			env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, SYNC_TOKEN: 's3cret', GOLDEN_HOUR_URL: 'http://127.0.0.1:9' },
			timeout: 60_000
		});
		expect(run.status).not.toBe(0);
		expect(existsSync(marker)).toBe(false);
		expect(existsSync(path.join(out, 'week-03.json'))).toBe(false);
		expect(readFileSync('head-coach/locations.json', 'utf8')).toBe(committed);
	});
});
