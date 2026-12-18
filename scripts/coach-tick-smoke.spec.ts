import { execFile } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { decide } from '#lib/domain/coach-decide.ts';
import { LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import { planSessions } from '#lib/domain/schedule.ts';
import { smokeDecision } from './coach-tick.ts';

// why: the tick runs as the workflow runs it, in a sandbox copy of the repo's data, with no network or paid model: the pull is a local server serving the real 2026-12-17 records, and the model is a fake `claude` CLI on PATH (a bare alias goes to the CLI) that answers with a valid week 4 a real model wrote (gpt-6.1-terra, eval round2b) and records the message it was sent
const repo = process.cwd();
const tick = path.join(repo, 'scripts/coach-tick.ts');
const fixtureFile = (name: string) => path.join(repo, 'scripts/fixtures/coach-tick', name);
const records: AnyRecord[] = (JSON.parse(readFileSync(fixtureFile('records-2026-12-17.json'), 'utf8')) as object[]).map((r) => ({ ...r, deviceId: 'fixture' }) as AnyRecord);

const fakeClaude = `#!/usr/bin/env node
const fs = require('node:fs');
const input = fs.readFileSync(0, 'utf8');
fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ argv: process.argv.slice(2), message: input }) + '\\n');
const sessions = JSON.parse(fs.readFileSync(process.env.FAKE_CLAUDE_WEEK, 'utf8'));
process.stdout.write(JSON.stringify({ structured_output: { sessions }, total_cost_usd: 0 }));
`;

let server: Server;
let url = '';

beforeAll(async () => {
	server = createServer((request, response) => {
		if (request.url === '/api/sync/records') {
			response.writeHead(200, { 'content-type': 'application/json' });
			response.end(JSON.stringify({ records }));
			return;
		}
		response.writeHead(404);
		response.end();
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const address = server.address();
	url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});
afterAll(() => {
	server.close();
});

const seededLog = `${JSON.stringify({ at: '2026-12-16T13:00:00.000Z', today: '2026-12-16', fingerprint: 'seeded|earlier', action: 'rewrite-days', week: 3, from: '2026-12-16', signals: [], model: 'seed', outcome: 'applied', costUsd: 0, seconds: 0 })}\n`;

interface Sandbox {
	dir: string;
	log: string;
	file: (rel: string) => string;
	read: (rel: string) => string | undefined;
	calls: () => { argv: string[]; message: string }[];
}

function sandbox(): Sandbox {
	const dir = mkdtempSync(path.join(tmpdir(), 'coach-tick-smoke-'));
	for (const sub of ['head-coach', 'plan', 'prompts', 'schemas', 'team', 'profiles']) cpSync(path.join(repo, sub), path.join(dir, sub), { recursive: true });
	rmSync(path.join(dir, 'head-coach/decisions.jsonl'), { force: true });
	// why: only the coach's week 2 exists, as on 2026-12-17; week 4 is the one a smoke run writes
	for (const week of ['03', '04']) rmSync(path.join(dir, `head-coach/weeks/week-${week}.json`), { force: true });
	writeFileSync(path.join(dir, 'head-coach/decisions.jsonl'), seededLog);
	mkdirSync(path.join(dir, 'bin'));
	writeFileSync(path.join(dir, 'bin/claude'), fakeClaude);
	chmodSync(path.join(dir, 'bin/claude'), 0o755);
	const file = (rel: string) => path.join(dir, rel);
	const read = (rel: string) => (existsSync(file(rel)) ? readFileSync(file(rel), 'utf8') : undefined);
	const log = file('claude-calls.jsonl');
	const calls = () => (read('claude-calls.jsonl') ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { argv: string[]; message: string });
	return { dir, log, file, read, calls };
}

function runTick(sb: Sandbox, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
	const env: NodeJS.ProcessEnv = {
		...process.env,
		PATH: `${sb.file('bin')}${path.delimiter}${process.env.PATH ?? ''}`,
		SYNC_TOKEN: 'fixture-token',
		GOLDEN_HOUR_URL: url,
		COACH_MODEL_REWRITE_WEEK: 'fake',
		COACH_MODEL_REWRITE_DAYS: 'fake',
		AI_GATEWAY_API_KEY: '',
		FAKE_CLAUDE_LOG: sb.log,
		FAKE_CLAUDE_WEEK: fixtureFile('coach-week-04-eval-output.json')
	};
	// why: the verify step copies the week as written, so the test sees what the checks saw before the smoke run put it back
	const verify = 'cp head-coach/weeks/week-04.json verified-week-04.json';
	return new Promise((resolve) => {
		execFile('node', [tick, '--verify', verify, ...args], { cwd: sb.dir, env, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
			resolve({ code: error ? ((error as { code?: number }).code ?? 1) : 0, stdout, stderr });
		});
	});
}

const said = (out: { stdout: string; stderr: string }) => `${out.stdout}\n${out.stderr}`.slice(-3000);

const lastJson =(stdout: string) => JSON.parse(stdout.slice(stdout.indexOf('{'))) as { smoke?: boolean; decisions?: unknown[]; results?: { outcome: string; fingerprint: string; error?: string }[] };

const fixtureWeek = (name: string) => PlanWeek.parse(JSON.parse(readFileSync(fixtureFile(name), 'utf8')));
const plan = planSessions([fixtureWeek('plan-week-01.json'), fixtureWeek('coach-week-02.json'), fixtureWeek('plan-week-03.json'), fixtureWeek('plan-week-04.json')]);
const calendar = LocationCalendar.parse(JSON.parse(readFileSync(fixtureFile('locations.json'), 'utf8')));

describe('claim S0: the fixture days are what the smoke tests assume', () => {
	it('on 2026-12-17 nothing is due and on 2026-12-18 week 4 is due (so 12-17 exercises the smoke decision and 12-18 a real one)', () => {
		expect(decide({ today: '2026-12-17', blockStart: '2026-11-30', plan, coachWeeks: [2], records, calendar, handled: [] })).toEqual([]);
		expect(decide({ today: '2026-12-18', blockStart: '2026-11-30', plan, coachWeeks: [2], records, calendar, handled: [] })).toEqual([expect.objectContaining({ action: 'rewrite-week', week: 4 })]);
	});
});

describe('claim S1: smokeDecision writes next week, as the Friday tick would', () => {
	it('on Thursday 2026-12-17 (week 3) it is a rewrite of week 4 for the nextWeekUnwritten signal (rules out rewriting the current week, which the athlete is training from)', () => {
		const d = smokeDecision('2026-12-17');
		expect(d).toMatchObject({ action: 'rewrite-week', week: 4 });
		expect(d.signals).toEqual([{ kind: 'nextWeekUnwritten', week: 4 }]);
	});

	it('its fingerprint differs from the real Friday decision for the same week (rules out a smoke run that could be mistaken for, or mark handled, the real decision)', () => {
		const [real] = decide({ today: '2026-12-18', blockStart: '2026-11-30', plan, coachWeeks: [2], records, calendar, handled: [] });
		const smoke = smokeDecision('2026-12-18');
		expect(real).toMatchObject({ action: 'rewrite-week', week: 4 });
		expect(smoke).toMatchObject({ action: 'rewrite-week', week: 4 });
		expect(smoke.fingerprint).not.toBe(real!.fingerprint);
		expect(smoke.fingerprint).not.toBe(smokeDecision('2026-12-25').fingerprint);
	});

	it('stays inside the 13-week block: before the block it writes week 1 and in week 13 it writes week 13 (rules out asking for week 0 or week 14)', () => {
		expect(smokeDecision('2026-11-20').week).toBeGreaterThanOrEqual(1);
		expect(smokeDecision('2026-11-20').week).toBeLessThanOrEqual(2);
		expect(smokeDecision('2027-02-27').week).toBe(13);
	});
});

describe('claim S2: --smoke runs the whole path, then puts the week back and logs no decision', () => {
	it('on a day with nothing due it still calls the model once, writes week 4 and runs the checks on it, then removes it and leaves decisions.jsonl byte-identical (rules out a smoke run that skips the model on a quiet day, skips the write, or leaves the week or a log line to publish)', async () => {
		const sb = sandbox();
		try {
			const out = await runTick(sb, ['--smoke', '--today=2026-12-17']);
			expect(out.code, said(out)).toBe(0);
			expect(sb.calls()).toHaveLength(1);
			const verified = sb.read('verified-week-04.json');
			expect(verified, 'the checks saw a written week 4').toBeDefined();
			expect(PlanWeek.parse(JSON.parse(verified!)).every((s) => s.week === 4)).toBe(true);
			expect(existsSync(sb.file('head-coach/weeks/week-04.json'))).toBe(false);
			expect(sb.read('head-coach/decisions.jsonl')).toBe(seededLog);
			const summary = lastJson(out.stdout);
			expect(summary.smoke).toBe(true);
			expect(summary.results?.map((r) => r.outcome)).toEqual(['applied']);
		} finally {
			rmSync(sb.dir, { recursive: true, force: true });
		}
	}, 120_000);

	it('on a day with a real decision due it answers that decision but still restores and logs nothing (rules out a smoke run that only guards its own synthetic decision)', async () => {
		const sb = sandbox();
		try {
			const out = await runTick(sb, ['--smoke', '--today=2026-12-18']);
			expect(out.code, said(out)).toBe(0);
			expect(sb.calls()).toHaveLength(1);
			expect(sb.read('verified-week-04.json')).toBeDefined();
			expect(existsSync(sb.file('head-coach/weeks/week-04.json'))).toBe(false);
			expect(sb.read('head-coach/decisions.jsonl')).toBe(seededLog);
		} finally {
			rmSync(sb.dir, { recursive: true, force: true });
		}
	}, 120_000);

	it('a week file that already existed is put back byte for byte, though the run wrote a different one (rules out restoring by deleting, or by re-serialising)', async () => {
		const sb = sandbox();
		try {
			const existing = `${JSON.stringify(JSON.parse(readFileSync(sb.file('plan/week-04.json'), 'utf8')), null, 1)}\n`;
			writeFileSync(sb.file('head-coach/weeks/week-04.json'), existing);
			const out = await runTick(sb, ['--smoke', '--today=2026-12-17']);
			expect(out.code, said(out)).toBe(0);
			expect(sb.calls()).toHaveLength(1);
			const verified = sb.read('verified-week-04.json');
			expect(verified).toBeDefined();
			expect(verified).not.toBe(existing);
			expect(sb.read('head-coach/weeks/week-04.json')).toBe(existing);
			expect(sb.read('head-coach/decisions.jsonl')).toBe(seededLog);
		} finally {
			rmSync(sb.dir, { recursive: true, force: true });
		}
	}, 120_000);

	it('control: the same day without --smoke keeps week 4 and appends exactly one applied decision (rules out the smoke assertions passing because the harness never writes)', async () => {
		const sb = sandbox();
		try {
			const out = await runTick(sb, ['--today=2026-12-18']);
			expect(out.code, said(out)).toBe(0);
			expect(existsSync(sb.file('head-coach/weeks/week-04.json'))).toBe(true);
			const log = sb.read('head-coach/decisions.jsonl') ?? '';
			expect(log.startsWith(seededLog)).toBe(true);
			const added = log.slice(seededLog.length).split('\n').filter(Boolean);
			expect(added).toHaveLength(1);
			expect(JSON.parse(added[0]!)).toMatchObject({ outcome: 'applied', action: 'rewrite-week', week: 4 });
		} finally {
			rmSync(sb.dir, { recursive: true, force: true });
		}
	}, 120_000);

	it('--smoke with --dry-run is a dry run: no model call, no week written, no log line (rules out smoke overriding an explicit dry run)', async () => {
		const sb = sandbox();
		try {
			const out = await runTick(sb, ['--smoke', '--dry-run', '--today=2026-12-17']);
			expect(out.code, said(out)).toBe(0);
			expect(sb.calls()).toHaveLength(0);
			expect(sb.read('verified-week-04.json')).toBeUndefined();
			expect(existsSync(sb.file('head-coach/weeks/week-04.json'))).toBe(false);
			expect(sb.read('head-coach/decisions.jsonl')).toBe(seededLog);
		} finally {
			rmSync(sb.dir, { recursive: true, force: true });
		}
	}, 120_000);
});

// why: the workflow's own expressions are evaluated, not grepped; GitHub's && and || return an operand as JavaScript's do, and a missing input (a scheduled run has none) is null, so the subset these expressions use maps onto JavaScript
const workflow = parse(readFileSync(path.join(repo, '.github/workflows/coach-tick.yml'), 'utf8')) as { jobs: { tick: { steps: { name?: string; if?: string; env?: Record<string, string>; run?: string }[] } } };
const steps = workflow.jobs.tick.steps;
const publish = steps.find((s) => s.run?.includes('git push'));
const tickStep = steps.find((s) => s.run?.includes('scripts/coach-tick.ts'));
interface Run {
	ref: string;
	inputs: Record<string, boolean | string | null>;
}
function evaluate(expression: string, run: Run): unknown {
	const body = expression.replace(/^\s*\$\{\{([\s\S]*)\}\}\s*$/, '$1');
	const js = body
		.replace(/\b(inputs|github)\.([A-Za-z_][\w-]*)/g, (_, scope: string, key: string) => `ctx.${scope}[${JSON.stringify(key)}]`)
		.replace(/==/g, '===')
		.replace(/format\(/g, 'ctx.format(');
	const format = (template: string, ...args: unknown[]) => template.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)]));
	return new Function('ctx', `return (${js});`)({ github: { ref: run.ref }, inputs: new Proxy(run.inputs, { get: (t, k: string) => t[k] ?? null }), format });
}
const shellArgs = (run: Run) => {
	const env = Object.fromEntries(Object.entries(tickStep?.env ?? {}).map(([k, v]) => [k, String(evaluate(v, run) ?? '')]));
	return (tickStep?.run ?? '').replace(/\$([A-Z_]+)/g, (_, name: string) => env[name] ?? '').split(/\s+/).filter(Boolean);
};
const runs: Record<string, Run> = {
	'scheduled on main': { ref: 'refs/heads/main', inputs: {} },
	'dispatched on main, real': { ref: 'refs/heads/main', inputs: { 'dry-run': false, smoke: false, today: '' } },
	'dispatched on main, default dry run': { ref: 'refs/heads/main', inputs: { 'dry-run': true, smoke: false, today: '' } },
	'dispatched on main, smoke (dry-run left at its default)': { ref: 'refs/heads/main', inputs: { 'dry-run': true, smoke: true, today: '' } },
	'dispatched on main, smoke with dry-run off': { ref: 'refs/heads/main', inputs: { 'dry-run': false, smoke: true, today: '' } },
	'dispatched from a branch, real': { ref: 'refs/heads/feat/coach-batch', inputs: { 'dry-run': false, smoke: false, today: '' } },
	'dispatched from a branch, smoke': { ref: 'refs/heads/feat/coach-batch', inputs: { 'dry-run': false, smoke: true, today: '' } }
};

describe('claim W1: the workflow publishes only main\'s real ticks', () => {
	it('the publish step is the one that pushes, and is guarded by a condition', () => {
		expect(publish?.if).toBeTruthy();
		expect(tickStep).toBeDefined();
	});

	const expected: Record<string, boolean> = {
		'scheduled on main': true,
		'dispatched on main, real': true,
		'dispatched on main, default dry run': false,
		'dispatched on main, smoke (dry-run left at its default)': false,
		'dispatched on main, smoke with dry-run off': false,
		'dispatched from a branch, real': false,
		'dispatched from a branch, smoke': false
	};
	for (const [name, run] of Object.entries(runs)) {
		it(`${name}: ${expected[name] ? 'publishes' : 'does not publish'} (rules out a guard that forgets the branch, the smoke flag or the dry run, or one that also stops the scheduled tick)`, () => {
			expect(Boolean(evaluate(publish!.if!, run))).toBe(expected[name]);
		});
	}
});

describe('claim W2: the workflow passes --smoke through, and smoke calls the model', () => {
	it('a smoke dispatch runs the tick with --smoke and without --dry-run, even with dry-run at its default true (rules out a smoke run that is silently a dry run)', () => {
		const args = shellArgs(runs['dispatched on main, smoke (dry-run left at its default)']!);
		expect(args).toContain('--smoke');
		expect(args).not.toContain('--dry-run');
	});

	it('a default dispatch is a dry run without --smoke, and the scheduled tick has neither (rules out the schedule running as smoke, which would never publish)', () => {
		const dry = shellArgs(runs['dispatched on main, default dry run']!);
		expect(dry).toContain('--dry-run');
		expect(dry).not.toContain('--smoke');
		const scheduled = shellArgs(runs['scheduled on main']!);
		expect(scheduled).not.toContain('--dry-run');
		expect(scheduled).not.toContain('--smoke');
	});
});

describe('claim R0: the triggered coach is sent the athlete record', () => {
	it('the message a smoke run sends holds an <athlete_record> with the days logged in the weeks shown, including the 2026-12-16 run and the 12-10 time off (rules out a tick that builds the record but never sends it)', async () => {
		const sb = sandbox();
		try {
			const out = await runTick(sb, ['--smoke', '--today=2026-12-17']);
			expect(out.code, said(out)).toBe(0);
			const message = sb.calls()[0]?.message ?? '';
			const open = message.indexOf('<athlete_record>');
			const close = message.indexOf('</athlete_record>');
			expect(open).toBeGreaterThanOrEqual(0);
			expect(close).toBeGreaterThan(open);
			const body = message.slice(open, close);
			for (const date of ['2026-12-01', '2026-12-03', '2026-12-07', '2026-12-10', '2026-12-15', '2026-12-16', '2026-12-17']) expect(body, date).toContain(`"${date}"`);
			expect(body).toContain('other_activity');
			expect(body).toContain('anonymised note 1 line 1');
		} finally {
			rmSync(sb.dir, { recursive: true, force: true });
		}
	}, 120_000);
});
