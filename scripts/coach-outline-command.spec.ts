import { execFile } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DecisionRecord } from '#lib/domain/coach-updates.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { frozenHeadCoach } from './fixtures/frozen-repo.ts';

// why: the real command on Friday 2026-12-18, when week 4 is due, with the athlete's real stay of week 7 set in the app. The pull is a local server; the model is a fake `claude` that answers an outline question with an outline and any other with a week 4 a real model wrote
const repo = process.cwd();
const fixtures = path.join(repo, 'scripts/fixtures/coach-tick');
const stay = { kind: 'away', from: '2027-01-11', to: '2027-01-14', place: 'outdoor', id: '01a2a000-0000-7000-8000-000000000001', loggedAt: '2026-12-17T08:00:00.000Z', deviceId: 'fixture', revision: 1 } as AnyRecord;
const records = [...(JSON.parse(readFileSync(path.join(fixtures, 'records-2026-12-17.json'), 'utf8')) as object[]).map((r) => ({ ...r, deviceId: 'fixture' })), stay];
const intent = 'Rest from lifting and run the paths.';
const fakeClaude = `#!/usr/bin/env node
const fs = require('node:fs');
const message = fs.readFileSync(0, 'utf8');
fs.appendFileSync('calls.jsonl', JSON.stringify(message) + '\\n');
const outline = { weeks: [{ week: 7, intent: ${JSON.stringify(intent)} }], tests: [] };
const week = () => ({ sessions: JSON.parse(fs.readFileSync(${JSON.stringify(path.join(fixtures, 'coach-week-04-eval-output.json'))}, 'utf8')) });
process.stdout.write(JSON.stringify({ structured_output: message.includes('<weeks_out_of_shape>') ? outline : week(), total_cost_usd: 0.01 }));
`;
const earlier = [
	['2026-12-10', 2, 'rewrite-days|w2|off:2026-12-10=other_activity'],
	['2026-12-16', 3, 'seeded|earlier']
].map(([today, week, fingerprint]) => `${JSON.stringify({ at: `${today}T07:17:00.000Z`, today, fingerprint, action: 'rewrite-days', week, from: today, signals: [], model: 'seed', outcome: 'applied', costUsd: 0, seconds: 0 })}\n`).join('');

// why: the outline of that stay as an earlier night logged it, and the stay as the app keeps it once removed
const cause = [11, 12, 13, 14].map((day) => `2027-01-${day}@outdoor`).join('+');
const outlined = `${earlier}${JSON.stringify({ at: '2026-12-17T07:17:00.000Z', today: '2026-12-17', fingerprint: `outline|shape:7=${cause}`, action: 'outline', week: 7, signals: [], model: 'seed', outcome: 'applied', costUsd: 0, seconds: 0, outline: { causes: [{ week: 7, cause }], weeks: [{ week: 7, intent }], tests: [] } })}\n`;
const cancelled = records.map((r) => (r === stay ? { ...r, revision: 2, deletedAt: '2026-12-17T18:00:00.000Z' } : r));

let server: Server;
let url = '';
let served: object[] = records;
beforeAll(async () => {
	server = createServer((request, response) => {
		response.writeHead(request.url === '/api/sync/records' ? 200 : 404, { 'content-type': 'application/json' });
		response.end(JSON.stringify({ records: served }));
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const address = server.address();
	url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});
afterAll(() => {
	server.close();
});

interface Before {
	log?: string;
	week4?: boolean;
	pulled?: object[];
}
async function tickFrom({ log: before = earlier, week4 = false, pulled = records }: Before, ...args: string[]) {
	served = pulled;
	const dir = mkdtempSync(path.join(tmpdir(), 'coach-outline-command-'));
	try {
		for (const sub of ['plan', 'prompts', 'schemas', 'team', 'profiles']) cpSync(path.join(repo, sub), path.join(dir, sub), { recursive: true });
		cpSync(frozenHeadCoach, path.join(dir, 'head-coach'), { recursive: true });
		writeFileSync(path.join(dir, 'head-coach/decisions.jsonl'), before);
		// why: with week 4 already written, nothing is due that Friday
		if (week4) cpSync(path.join(repo, 'e2e/fixtures/plan/week-04.json'), path.join(dir, 'head-coach/weeks/week-04.json'));
		mkdirSync(path.join(dir, 'bin'));
		writeFileSync(path.join(dir, 'bin/claude'), fakeClaude);
		chmodSync(path.join(dir, 'bin/claude'), 0o755);
		const env = { ...process.env, PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH ?? ''}`, SYNC_TOKEN: 'fixture', GOLDEN_HOUR_URL: url, COACH_MODEL_OUTLINE: 'fake', COACH_MODEL_REWRITE_WEEK: 'fake', COACH_MODEL_REWRITE_DAYS: 'fake', AI_GATEWAY_API_KEY: '' };
		const out = await new Promise<{ code: number; text: string }>((resolve) => {
			execFile('node', [path.join(repo, 'scripts/coach-tick.ts'), '--today=2026-12-18', ...args], { cwd: dir, env, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => resolve({ code: error ? 1 : 0, text: `${stdout}\n${stderr}`.slice(-3000) }));
		});
		const read = (file: string) => (existsSync(path.join(dir, file)) ? readFileSync(path.join(dir, file), 'utf8') : '');
		const lines = (text: string) => text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as unknown);
		const log = read('head-coach/decisions.jsonl');
		return { ...out, log, added: lines(log.slice(before.length)) as DecisionRecord[], calls: lines(read('calls.jsonl')) as string[], week4: read('head-coach/weeks/week-04.json') };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const tick = (...args: string[]) => tickFrom({}, ...args);

describe('claim 2: the command logs the end of an outline whose trip was cancelled ahead', () => {
	const quiet = { log: outlined, week4: true, pulled: cancelled };

	it('on a night with nothing else to do: one line, no model call and no cost; the next run over that log adds nothing (rules out a quiet night that exits before it writes, or a line every night)', async () => {
		const run = await tickFrom(quiet);
		expect(run.code, run.text).toBe(0);
		expect(run.calls).toEqual([]);
		expect(run.added).toEqual([expect.objectContaining({ action: 'outline-ended', outcome: 'applied', today: '2026-12-18', costUsd: 0, ended: [{ week: 7, cause }] })]);
		const next = await tickFrom({ ...quiet, log: run.log });
		expect([next.code, next.calls, next.added], next.text).toEqual([0, [], []]);
	});

	it('on the night week 4 is due: the line is logged before the week, whose write is not told of the outline (rules out a week written to serve a cancelled trip)', async () => {
		const run = await tickFrom({ ...quiet, week4: false });
		expect(run.code, run.text).toBe(0);
		expect(run.added.map((r) => [r.action, r.outcome])).toEqual([['outline-ended', 'applied'], ['rewrite-week', 'applied']]);
		expect(run.calls).toHaveLength(1);
		expect(run.calls[0]).not.toContain(intent);
	});

	it.each(['--dry-run', '--smoke'])('a %s run logs nothing (rules out a trial run that ends an outline)', async (flag) => {
		const run = await tickFrom(quiet, flag);
		expect(run.code, run.text).toBe(0);
		expect(run.log).toBe(outlined);
	});
});

describe('claim 6: the command outlines the block before it writes the week, and only a real run leaves a trace', () => {
	it('with week 7 out of shape and week 4 due: the outline is asked first, the write of week 4 already carries its line, and both are logged in that order (rules out an outline decided after the write, or one the same night does not read)', async () => {
		const run = await tick();
		expect(run.code, run.text).toBe(0);
		expect(run.calls).toHaveLength(2);
		expect([run.calls[0]!.includes('<weeks_out_of_shape>'), run.calls[1]!.includes('Write week 4:')]).toEqual([true, true]);
		expect(run.calls[1]).toContain(intent);
		expect(run.added.map((r) => [r.action, r.outcome, r.today, r.week])).toEqual([['outline', 'applied', '2026-12-18', 7], ['rewrite-week', 'applied', '2026-12-18', 4]]);
		expect(run.added[0]!.outline).toMatchObject({ weeks: [{ week: 7, intent }], tests: [] });
		expect(run.added[0]!.costUsd).toBeCloseTo(0.01);
		expect(run.week4).not.toBe('');
	});

	it('a smoke run asks the same two questions and logs nothing (rules out an outline line that a later real run would follow)', async () => {
		const run = await tick('--smoke');
		expect(run.code, run.text).toBe(0);
		expect(run.calls).toHaveLength(2);
		expect(run.calls[1]).toContain(intent);
		expect([run.log, run.week4]).toEqual([earlier, '']);
	});

	it('a dry run names the outline question, calls no model and logs nothing (rules out a dry run that hides what the night would ask)', async () => {
		const run = await tick('--dry-run');
		expect(run.code, run.text).toBe(0);
		expect(run.calls).toEqual([]);
		expect(run.text).toContain('back_squat');
		expect([run.log, run.week4]).toEqual([earlier, '']);
	});
});
