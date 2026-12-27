import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AwayRecord } from '#lib/domain/away.ts';
import { frozenHeadCoach, frozenRepo } from './fixtures/frozen-repo.ts';
import { formatCalendar, syncCalendar } from './locations-pull.ts';

// why: the calendar as the head coach planned week 2 from it, three days with a choice of two places; frozen, because the nightly pull rewrites the live one
const committed = readFileSync(path.join(frozenHeadCoach, 'locations.json'), 'utf8');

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
		// why: fixed (oracle): the result now also names every date a live stay covers (home included), which is what the waiting list is built from
		expect(await syncCalendar(file, env, fetcher)).toEqual({ written: true, covered: ['2026-12-09', '2026-12-10', '2026-12-16', '2026-12-17', '2026-12-18'] });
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
		const unsorted = tempCalendar('{"2026-12-20":["home","rec"],"2026-12-08":["globo","outdoor"]}');
		await syncCalendar(unsorted, env, serving([stay('2026-12-14', '2026-12-14', 'hotel', '2026-12-14T08:00:00.000-07:00')]).fetcher);
		expect(readFileSync(unsorted, 'utf8')).toBe('{\n\t"2026-12-08": ["globo", "outdoor"],\n\t"2026-12-14": "hotel",\n\t"2026-12-20": ["home", "rec"]\n}\n');
		expect(formatCalendar({})).toBe('{}\n');
	});

	const trip = stay('2026-12-16', '2026-12-19', 'hotel', '2026-12-14T08:00:00.000-07:00');
	it.each<[string, AwayRecord, Record<string, string>]>([
		['removed', { ...trip, revision: 2, deletedAt: '2026-12-15T09:00:00.000-07:00' }, {}],
		['shortened to end two days sooner', { ...trip, revision: 2, to: '2026-12-17' }, { '2026-12-16': 'hotel', '2026-12-17': 'hotel' }]
	])('a stay an earlier pull wrote, then %s in the app: the next pull drops the days it no longer covers, and every choice of places written by hand stays (rules out keeping what no stay covers, reading only tombstones, or clearing the file down to the stays)', async (_what, changed, left) => {
		const file = tempCalendar();
		const choices = JSON.parse(committed) as Record<string, unknown>;
		expect(Object.values(choices).filter(Array.isArray)).toHaveLength(3);
		await syncCalendar(file, env, serving([trip]).fetcher);
		expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ...choices, '2026-12-16': 'hotel', '2026-12-17': 'hotel', '2026-12-18': 'hotel', '2026-12-19': 'hotel' });
		await syncCalendar(file, env, serving([changed]).fetcher);
		expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ...choices, ...left });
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
		const cwd = frozenRepo();
		const run = spawnSync(process.execPath, [path.resolve('scripts/head-coach.ts'), 'write', '--week', '3', '--out', out], {
			cwd,
			encoding: 'utf8',
			env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, SYNC_TOKEN: 's3cret', GOLDEN_HOUR_URL: 'http://127.0.0.1:9' },
			timeout: 60_000
		});
		expect(run.status).not.toBe(0);
		expect(run.stderr).toContain('fetch failed');
		expect(existsSync(marker)).toBe(false);
		expect(existsSync(path.join(out, 'week-03.json'))).toBe(false);
		expect(readFileSync(path.join(cwd, 'head-coach/locations.json'), 'utf8')).toBe(committed);
	});
});

// why: the waiting list is printed by the CLI itself, so the claim is proved on its output: a copy of the real plan and calendar in a scratch directory, the app served locally, and today fixed at Mon Dec 14
describe('claim 4: pnpm locations:pull lists as waiting on the coach only days a stay set in the app covers whose planned place does not fit', () => {
	const repo = path.resolve(import.meta.dirname, '..');
	const plannedAt = (date: string) => {
		for (let week = 1; week <= 13; week++) {
			const sessions = JSON.parse(readFileSync(path.join(repo, 'plan', `week-${String(week).padStart(2, '0')}.json`), 'utf8')) as { date: string; location: string }[];
			const session = sessions.find((s) => s.date === date);
			if (session) return session.location;
		}
		return undefined;
	};

	const fixToday = [
		`const fixed = Date.parse('2026-12-14T12:00:00Z');`,
		'const Real = Date;',
		'globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };',
		''
	].join('\n');

	const runPull = async (records: unknown[]): Promise<{ status: number | null; stdout: string; stderr: string; calendar: unknown }> => {
		const cwd = mkdtempSync(path.join(tmpdir(), 'locations-pull-cli-'));
		cpSync(path.join(repo, 'plan'), path.join(cwd, 'plan'), { recursive: true });
		mkdirSync(path.join(cwd, 'head-coach'));
		writeFileSync(path.join(cwd, 'head-coach', 'locations.json'), committed);
		const preload = path.join(cwd, 'today.mjs');
		writeFileSync(preload, fixToday);
		const server = createServer((req, res) => {
			res.setHeader('content-type', 'application/json');
			res.end(JSON.stringify(req.headers.authorization === 'Bearer s3cret' ? { records } : { records: [] }));
		});
		await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
		try {
			const { port } = server.address() as AddressInfo;
			const child = spawn(process.execPath, ['--import', preload, path.join(repo, 'scripts', 'locations-pull.ts')], {
				cwd,
				env: { ...process.env, SYNC_TOKEN: 's3cret', GOLDEN_HOUR_URL: `http://127.0.0.1:${port}` }
			});
			let stdout = '';
			let stderr = '';
			child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
			child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
			const status = await new Promise<number | null>((done) => child.on('close', done));
			return { status, stdout, stderr, calendar: JSON.parse(readFileSync(path.join(cwd, 'head-coach', 'locations.json'), 'utf8')) };
		} finally {
			server.close();
		}
	};

	const waitingDates = (stdout: string) => {
		const [, list = ''] = stdout.split(/Waiting on the coach[^\n]*\n/);
		return [...list.matchAll(/^(\d{4}-\d{2}-\d{2}):/gm)].map((m) => m[1]);
	};

	it('fixture: the real plan has Dec 16-18 at home and Jan 22 and Feb 1 at the rec center, and the committed calendar names none of those dates', () => {
		expect(['2026-12-16', '2026-12-17', '2026-12-18'].map(plannedAt)).toEqual(['home', 'home', 'home']);
		expect(['2027-01-22', '2027-02-01'].map(plannedAt)).toEqual(['rec', 'rec']);
		const named = Object.keys(JSON.parse(committed) as object);
		for (const date of ['2026-12-16', '2026-12-17', '2026-12-18', '2027-01-22', '2027-02-01']) expect(named).not.toContain(date);
	});

	it('a hotel stay over two home days lists both; a home stay on a home day, a rec stay on a rec day and a rec day with no stay are not listed (rules out main’s every-mismatch list, which names Feb 1, and listing every covered day whether it fits or not)', async () => {
		const run = await runPull([
			stay('2026-12-16', '2026-12-17', 'hotel', '2026-12-14T08:00:00.000-07:00'),
			stay('2026-12-18', '2026-12-18', 'home', '2026-12-14T08:00:00.000-07:00'),
			stay('2027-01-22', '2027-01-22', 'rec', '2026-12-14T08:00:00.000-07:00')
		]);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		expect(run.calendar).toMatchObject({ '2026-12-16': 'hotel', '2026-12-17': 'hotel', '2027-01-22': 'rec' });
		expect(waitingDates(run.stdout)).toEqual(['2026-12-16', '2026-12-17']);
		expect(run.stdout).toMatch(/^2026-12-16: planned at home, but the calendar allows hotel\.$/m);
	});

	it('with no stays at all nothing is waiting, though the coach planned rec-center days (rules out the coach’s own away days reading as waiting on the coach)', async () => {
		const run = await runPull([]);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		expect(run.stdout).not.toMatch(/Waiting on the coach/);
		expect(run.stdout).not.toMatch(/2027-02-01/);
	});
});
