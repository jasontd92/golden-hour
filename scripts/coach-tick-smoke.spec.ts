import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { decide } from '#lib/domain/coach-decide.ts';
import { coachUpdates, type DecisionRecord } from '#lib/domain/coach-updates.ts';
import { LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import { planSessions } from '#lib/domain/schedule.ts';
import { handledFingerprints, smokeDecision } from './coach-tick.ts';
import { frozenHeadCoach } from './fixtures/frozen-repo.ts';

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
let serving = records;
let requests = 0;
let url = '';

beforeAll(async () => {
	server = createServer((request, response) => {
		requests++;
		if (request.url === '/api/sync/records') {
			response.writeHead(200, { 'content-type': 'application/json' });
			response.end(JSON.stringify({ records: serving }));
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

// why: the 12-10 press day off would have been asked about and answered before 12-17, so the sandbox's log holds that answer as production's would
const answered = 'rewrite-days|w2|off:2026-12-10=other_activity';
const sandboxLog = `${JSON.stringify({ at: '2026-12-10T07:17:00.000Z', today: '2026-12-10', fingerprint: answered, action: 'rewrite-days', week: 2, from: '2026-12-10', signals: [{ kind: 'timeOffAhead', days: [{ date: '2026-12-10', reason: 'other_activity' }] }], model: 'seed', outcome: 'applied', costUsd: 0, seconds: 0 })}\n${seededLog}`;

interface Sandbox {
	dir: string;
	log: string;
	file: (rel: string) => string;
	read: (rel: string) => string | undefined;
	calls: () => { argv: string[]; message: string }[];
}

function sandbox(): Sandbox {
	const dir = mkdtempSync(path.join(tmpdir(), 'coach-tick-smoke-'));
	for (const sub of ['plan', 'prompts', 'schemas', 'team', 'profiles']) cpSync(path.join(repo, sub), path.join(dir, sub), { recursive: true });
	// why: only the coach's week 2 exists, as on 2026-12-17; week 4 is the one a smoke run writes
	cpSync(frozenHeadCoach, path.join(dir, 'head-coach'), { recursive: true });
	writeFileSync(path.join(dir, 'head-coach/decisions.jsonl'), sandboxLog);
	mkdirSync(path.join(dir, 'bin'));
	writeFileSync(path.join(dir, 'bin/claude'), fakeClaude);
	chmodSync(path.join(dir, 'bin/claude'), 0o755);
	const file = (rel: string) => path.join(dir, rel);
	const read = (rel: string) => (existsSync(file(rel)) ? readFileSync(file(rel), 'utf8') : undefined);
	const log = file('claude-calls.jsonl');
	const calls = () => (read('claude-calls.jsonl') ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { argv: string[]; message: string });
	return { dir, log, file, read, calls };
}

function runTick(sb: Sandbox, args: string[], over: { env?: Record<string, string>; verify?: string } = {}): Promise<{ code: number; stdout: string; stderr: string }> {
	const env: NodeJS.ProcessEnv = {
		...process.env,
		PATH: `${sb.file('bin')}${path.delimiter}${process.env.PATH ?? ''}`,
		SYNC_TOKEN: 'fixture-token',
		GOLDEN_HOUR_URL: url,
		COACH_MODEL_REWRITE_WEEK: 'fake',
		COACH_MODEL_REWRITE_DAYS: 'fake',
		AI_GATEWAY_API_KEY: '',
		FAKE_CLAUDE_LOG: sb.log,
		FAKE_CLAUDE_WEEK: fixtureFile('coach-week-04-eval-output.json'),
		...over.env
	};
	// why: the verify step copies the week as written, so the test sees what the checks saw before the smoke run put it back
	const verify = over.verify ?? 'cp head-coach/weeks/week-04.json verified-week-04.json';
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
		expect(decide({ today: '2026-12-17', blockStart: '2026-11-30', plan, coachWeeks: [2], records, calendar, handled: [answered] })).toEqual([]);
		expect(decide({ today: '2026-12-18', blockStart: '2026-11-30', plan, coachWeeks: [2], records, calendar, handled: [answered] })).toEqual([expect.objectContaining({ action: 'rewrite-week', week: 4 })]);
	});
});

describe('claim S1: smokeDecision writes next week, as the Friday tick would', () => {
	it('on Thursday 2026-12-17 (week 3) it is a rewrite of week 4 for the nextWeekUnwritten signal (rules out rewriting the current week, which the athlete is training from)', () => {
		const d = smokeDecision('2026-12-17');
		expect(d).toMatchObject({ action: 'rewrite-week', week: 4 });
		expect(d.signals).toEqual([{ kind: 'nextWeekUnwritten', week: 4 }]);
	});

	it('its fingerprint differs from the real Friday decision for the same week (rules out a smoke run that could be mistaken for, or mark handled, the real decision)', () => {
		const [real] = decide({ today: '2026-12-18', blockStart: '2026-11-30', plan, coachWeeks: [2], records, calendar, handled: [answered] });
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
			expect(sb.read('head-coach/decisions.jsonl')).toBe(sandboxLog);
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
			expect(sb.read('head-coach/decisions.jsonl')).toBe(sandboxLog);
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
			expect(sb.read('head-coach/decisions.jsonl')).toBe(sandboxLog);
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
			expect(log.startsWith(sandboxLog)).toBe(true);
			const added = log.slice(sandboxLog.length).split('\n').filter(Boolean);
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
			expect(sb.read('head-coach/decisions.jsonl')).toBe(sandboxLog);
		} finally {
			rmSync(sb.dir, { recursive: true, force: true });
		}
	}, 120_000);
});

// why: the real command, started at a chosen instant: only the process's clock is set, so the window, the date and the log are read as production reads them
describe('claim 10: --nightly acts only at night, and once a night', () => {
	const startAt = (sb: Sandbox, instant: string, args: string[] = ['--nightly']) => {
		writeFileSync(sb.file('clock.mjs'), `const Real = Date; const at = Real.parse(process.env.STARTED_AT); globalThis.Date = class extends Real { constructor(...args) { if (args.length > 0) super(...args); else super(at); } static now() { return at; } };\n`);
		requests = 0;
		return runTick(sb, args, { env: { STARTED_AT: instant, NODE_OPTIONS: `--import=${sb.file('clock.mjs')}`, ATHLETE_TZ: 'America/Denver' } });
	};
	const friday = JSON.stringify({ at: '2026-12-18T07:20:00.000Z', today: '2026-12-18', fingerprint: 'rewrite-days|w3|off:2026-12-19=sick', action: 'rewrite-days', week: 3, from: '2026-12-19', signals: [], model: 'seed', outcome: 'failed', costUsd: 0, seconds: 0 });
	const inSandbox = async (check: (sb: Sandbox) => Promise<void>) => {
		const sb = sandbox();
		try {
			await check(sb);
		} finally {
			rmSync(sb.dir, { recursive: true, force: true });
		}
	};
	const untouched = (sb: Sandbox, log: string) => {
		expect(requests, 'requests for the record').toBe(0);
		expect(sb.calls(), 'model calls').toHaveLength(0);
		expect(sb.read('head-coach/decisions.jsonl')).toBe(log);
	};

	it('on Friday 12-18, with week 4 due: at 23:17 and 05:17 in Denver it asks for no record and no model and exits 0; at 00:17 it writes week 4; an hour later that night it does nothing more (rules out a window checked after the pull, in UTC, or a second paid run the same night)', () => inSandbox(async (sb) => {
		for (const instant of ['2026-12-18T06:17:00Z', '2026-12-18T12:17:00Z', '2026-12-18T19:17:00Z']) {
			const out = await startAt(sb, instant);
			expect(out.code, said(out)).toBe(0);
			untouched(sb, sandboxLog);
		}
		const out = await startAt(sb, '2026-12-18T07:17:00Z');
		expect(out.code, said(out)).toBe(0);
		expect(requests).toBeGreaterThan(0);
		expect(sb.calls()).toHaveLength(1);
		const log = sb.read('head-coach/decisions.jsonl')!;
		expect(JSON.parse(log.trim().split('\n').at(-1)!)).toMatchObject({ today: '2026-12-18', action: 'rewrite-week', week: 4, outcome: 'applied' });
		rmSync(sb.log);
		expect((await startAt(sb, '2026-12-18T08:17:00Z')).code).toBe(0);
		untouched(sb, log);
	}), 120_000);

	it('a decision that failed earlier the same night also ends it; one logged the night before does not (rules out waiting only for a success, which would spend both tries in two hours, or a stop that lasts)', () => inSandbox(async (sb) => {
		const log = `${sandboxLog}${friday}\n`;
		writeFileSync(sb.file('head-coach/decisions.jsonl'), log);
		expect((await startAt(sb, '2026-12-18T09:17:00Z')).code).toBe(0);
		untouched(sb, log);
		const next = await startAt(sb, '2026-12-19T07:17:00Z');
		expect(next.code, said(next)).toBe(0);
		expect(sb.calls()).toHaveLength(1);
	}), 120_000);

	it('a manual run acts at noon, on a date that already has a decision (rules out limits that also stop a person)', () => inSandbox(async (sb) => {
		writeFileSync(sb.file('head-coach/decisions.jsonl'), `${sandboxLog}${friday}\n`);
		const out = await startAt(sb, '2026-12-18T19:17:00Z', []);
		expect(out.code, said(out)).toBe(0);
		expect(sb.calls()).toHaveLength(1);
	}), 120_000);
});

describe('claim 7: the retest week, asked about a lift missed the week before, may come back unchanged', () => {
	it('week 12 written, the 2027-02-12 deadlift marked off: the judge returns week 12 as it stands, and the tick accepts it on the first answer, having demanded no lift and said that no change is fine (rules out keep_lifts carrying the deadlift into a week with no place for it, so every answer is refused and paid for twice)', async () => {
		const sb = sandbox();
		const day = '2027-02-12';
		serving = [{ kind: 'timeOff', id: '01a2a000-0000-7000-8000-000000000001', from: day, to: day, reason: 'sick', loggedAt: '2027-02-13T01:00:00.000Z', deviceId: 'fixture', revision: 1 } as AnyRecord];
		try {
			// why: the committee's retest week in the form a coach must write it (rest and effort as fields, no rest in text), since signed text passes only where it stands
			const week12 = JSON.stringify(
				fixtureWeek('plan-week-12.json').map(({ check: _check, ...s }) => ({
					...s,
					rpe: 8,
					why: 'Retest week.',
					blocks: s.blocks.map(({ notes: _notes, detail: _detail, ...b }) => ({ ...b, ...(b.prescriptions.some((p) => p.kind === 'fixedSets' || p.kind === 'maxReps') ? { restSeconds: 180 } : {}), prescriptions: b.prescriptions.map((p) => (p.kind === 'freeText' ? { ...p, text: 'As planned.' } : p)) }))
				}))
			);
			writeFileSync(sb.file('week-12-answer.json'), week12);
			writeFileSync(sb.file('head-coach/weeks/week-12.json'), week12);
			const out = await runTick(sb, ['--today=2027-02-15'], { verify: 'true', env: { FAKE_CLAUDE_WEEK: sb.file('week-12-answer.json') } });
			expect(out.code, `${said(out)}\n${/Your last answer failed validation:[\s\S]*/.exec(sb.calls()[1]?.message ?? '')?.[0] ?? ''}`).toBe(0);
			expect(sb.calls()).toHaveLength(1);
			const { message } = sb.calls()[0]!;
			expect(message).not.toContain('<keep_lifts>');
			for (const words of [day, 'deadlift', 'leaving it as it is is a valid answer']) expect(message).toContain(words);
			const content = (text: string) => PlanWeek.parse(JSON.parse(text)).map(({ id: _id, signedBy: _signed, ...rest }) => rest);
			expect(content(sb.read('head-coach/weeks/week-12.json')!)).toEqual(content(week12));
			expect(JSON.parse(sb.read('head-coach/decisions.jsonl')!.trim().split('\n').at(-1)!)).toMatchObject({ outcome: 'applied', week: 12, from: '2027-02-15', attempts: 1 });
		} finally {
			serving = records;
			rmSync(sb.dir, { recursive: true, force: true });
		}
	}, 120_000);
});

// why: the workflow's own expressions are evaluated, not grepped; GitHub's && and || return an operand as JavaScript's do, and a missing value (a scheduled run has no inputs) compares as empty, so the subset these expressions use maps onto JavaScript
interface Step {
	id?: string;
	name?: string;
	if?: string | boolean;
	uses?: string;
	with?: Record<string, unknown>;
	env?: Record<string, string>;
	run?: string;
	'continue-on-error'?: unknown;
}
interface Job {
	name?: string;
	needs?: string | string[];
	if?: string | boolean;
	uses?: string;
	with?: Record<string, unknown>;
	env?: Record<string, string>;
	outputs?: Record<string, string>;
	permissions?: Record<string, string>;
	steps?: Step[];
	'continue-on-error'?: unknown;
}
interface Workflow {
	permissions?: Record<string, string>;
	jobs: Record<string, Job>;
}
type Result = 'success' | 'failure' | 'cancelled' | 'skipped';
interface Run {
	ref: string;
	event: string;
	inputs: Record<string, boolean | string | null>;
	payload?: object;
}
interface Scope {
	needs?: Record<string, { result: Result; outputs: Record<string, string> }>;
	steps?: Record<string, { outcome: Result; outputs: Record<string, string> }>;
	ok?: boolean;
	cancelled?: boolean;
}

const workflowIn = (name: string) => parse(readFileSync(path.join(repo, '.github/workflows', name), 'utf8')) as Workflow;
const workflow = workflowIn('coach-tick.yml');
const ci = workflowIn('ci.yml');
const tickStep = Object.values(workflow.jobs).flatMap((job) => job.steps ?? []).find((s) => s.run?.includes('scripts/coach-tick.ts'));

function evaluate(expression: string, run: Run, scope: Scope = {}): unknown {
	const js = expression
		.replace(/^\s*\$\{\{([\s\S]*)\}\}\s*$/, '$1')
		.replace(/\b(inputs|github|needs|steps|vars|secrets)((?:\.[\w-]+)+)/g, (_, root: string, rest: string) => `ctx.get(${JSON.stringify(root + rest)})`)
		.replace(/([!=])=(?!=)/g, '$1==')
		.replace(/\b(format|success|failure|cancelled|always)\(/g, 'ctx.$1(');
	const values: Record<string, unknown> = { github: { ref: run.ref, event_name: run.event, event: run.payload, token: 'fixture' }, inputs: run.inputs, needs: scope.needs, steps: scope.steps, secrets: { SYNC_TOKEN: 'fixture', AI_GATEWAY_API_KEY: 'fixture' } };
	const get = (dotted: string) => dotted.split('.').reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], values) ?? '';
	const format = (template: string, ...args: unknown[]) => template.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)]));
	const { ok = true, cancelled = false } = scope;
	return new Function('ctx', `return (${js});`)({ get, format, success: () => ok && !cancelled, failure: () => !ok, cancelled: () => cancelled, always: () => true });
}
const fill = (value: unknown, run: Run, scope?: Scope) => String(value ?? '').replace(/\$\{\{[\s\S]*?\}\}/g, (expression) => String(evaluate(expression, run, scope)));
const fillAll = (values: Record<string, unknown> | undefined, run: Run, scope?: Scope) => Object.fromEntries(Object.entries(values ?? {}).map(([k, v]) => [k, fill(v, run, scope)]));
// why: GitHub adds success() to any condition that names no status function
const holds = (condition: string | boolean | undefined, run: Run, scope: Scope) => {
	const text = String(condition ?? 'success()');
	return (/\b(success|failure|cancelled|always)\(/.test(text) || Boolean(evaluate('success()', run, scope))) && Boolean(evaluate(text, run, scope));
};
const shellArgs = (run: Run) => {
	const env = fillAll(tickStep?.env, run);
	return (tickStep?.run ?? '').replace(/\$([A-Z_]+)/g, (_, name: string) => env[name] ?? '').split(/\s+/).filter(Boolean);
};

const main = 'refs/heads/main';
const branch = 'refs/heads/feat/coach-batch';
const dispatched = (ref: string, dryRun: boolean, smoke: boolean): Run => ({ ref, event: 'workflow_dispatch', inputs: { 'dry-run': dryRun, smoke, today: '' } });
const runs = {
	'scheduled on main': { ref: main, event: 'schedule', inputs: {} },
	'dispatched on main, real': dispatched(main, false, false),
	'dispatched on main, default dry run': dispatched(main, true, false),
	'dispatched on main, smoke (dry-run left at its default)': dispatched(main, true, true),
	'dispatched on main, smoke with dry-run off': dispatched(main, false, true),
	'dispatched from a branch, real': dispatched(branch, false, false),
	'dispatched from a branch, smoke': dispatched(branch, false, true)
} satisfies Record<string, Run>;
const scheduled = runs['scheduled on main'];

// why: the whole job graph runs here against a local bare remote: its conditions, its outputs, its permissions and its own shell, with only the model, the runner's setup and ci.yml's verdict standing in, so any job that moves main in any way is seen
const fakeTick = `
const fs = require('node:fs');
const path = require('node:path');
const { calls, decisions, crash, week } = JSON.parse(process.env.FAKE_TICK);
const args = process.argv.slice(2);
fs.appendFileSync(calls, JSON.stringify(args) + '\\n');
if (args.includes('--dry-run') || args.includes('--smoke')) process.exit(0);
if (crash) process.exit(1);
for (const outcome of decisions) {
	const action = outcome === 'applied' ? 'rewrite-week' : 'rewrite-days';
	const record = { at: new Date().toISOString(), today: '2026-12-18', fingerprint: 'fp-' + action, action, week: outcome === 'applied' ? 4 : 3, ...(outcome === 'failed' ? { from: '2026-12-19' } : {}), signals: [], model: 'fake', outcome, costUsd: 0.09, seconds: 109, attempts: 2, ...(outcome === 'applied' ? { dose: { sessions: 6 }, change: '2026-12-18-w04-week' } : { error: 'the tick own error' }) };
	if (outcome === 'applied') {
		for (const dir of ['head-coach/weeks', 'head-coach/changes']) fs.mkdirSync(dir, { recursive: true });
		fs.writeFileSync('head-coach/weeks/week-04.json', week + '\\n');
		fs.writeFileSync('head-coach/changes/2026-12-18-w04-week.json', JSON.stringify({ before: [], after: JSON.parse(week) }) + '\\n');
	}
	fs.appendFileSync('head-coach/decisions.jsonl', JSON.stringify(record) + '\\n');
}
process.exit(decisions.includes('failed') ? 1 : 0);
`;
// why: GitHub as it will be: a status needs a token, statuses: write and a commit GitHub already has, and main takes no commit without ci-ok on that exact commit, whoever pushes
const fakeGh = `
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { GH_TOKEN, CAN_WRITE, CAN_POST, ORIGIN, STATUSES, GITHUB_REPOSITORY } = process.env;
const fail = (why) => { console.error('gh: ' + why); process.exit(1); };
const [command, ...rest] = process.argv.slice(2);
if (command !== 'api') fail('this harness only knows gh api');
if (!GH_TOKEN) fail('set the GH_TOKEN environment variable');
let method, target;
const fields = {};
while (rest.length > 0) {
	const arg = rest.shift();
	if (arg === '-X') method = rest.shift();
	else if (arg === '-f') {
		const pair = rest.shift();
		fields[pair.slice(0, pair.indexOf('='))] = pair.slice(pair.indexOf('=') + 1);
	} else if (arg.startsWith('-') || target) fail('this harness does not know ' + arg);
	else target = arg;
}
method ??= Object.keys(fields).length > 0 ? 'POST' : 'GET';
const route = (target ?? '').replace('repos/' + GITHUB_REPOSITORY + '/', '');
const git = (...args) => execFileSync('git', ['--git-dir', ORIGIN, ...args], { stdio: 'pipe' });
if (method === 'DELETE' && route.startsWith('git/refs/heads/')) {
	if (CAN_WRITE !== 'yes') fail('403: needs contents: write');
	const ref = route.slice('git/'.length);
	try { git('rev-parse', '--verify', ref); } catch { fail('422: no ' + ref); }
	git('update-ref', '-d', ref);
} else if (method === 'POST' && /^statuses\\/[0-9a-f]{40}$/.test(route)) {
	if (CAN_POST !== 'yes') fail('403: needs statuses: write');
	const sha = route.slice('statuses/'.length);
	try { git('cat-file', '-e', sha + '^{commit}'); } catch { fail('422: no commit found for ' + sha); }
	if (!['success', 'failure', 'error', 'pending'].includes(fields.state) || (fields.description ?? '').length > 140) fail('422: invalid status');
	fs.appendFileSync(STATUSES, [sha, fields.context ?? 'default', fields.state].join(' ') + '\\n');
} else fail('this harness does not know ' + method + ' ' + target);
`;
const mainRule = (statuses: string) => `#!/bin/sh
while read -r old new ref; do
	[ "$ref" = refs/heads/main ] || continue
	latest=$(grep "^$new ci-ok " "${statuses}" | tail -n 1)
	[ "$latest" = "$new ci-ok success" ] || { echo "GH013: required status check ci-ok is expected on $new" >&2; exit 1; }
done
`;
const coachWeek4 = JSON.stringify(JSON.parse(readFileSync(fixtureFile('coach-week-04-eval-output.json'), 'utf8')));

interface World {
	dir: string;
	origin: string;
	git: (...args: string[]) => string;
	commitTo: (ref: string, files: Record<string, string>) => string;
	log: () => DecisionRecord[];
	tip: (name: string) => string;
	branches: () => string[];
	statuses: string;
	posted: () => string[];
}

const worlds: string[] = [];
afterAll(() => {
	for (const dir of worlds) rmSync(dir, { recursive: true, force: true });
});
const quietGit = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };

function world(escapes: Record<string, object> = {}): World {
	const dir = mkdtempSync(path.join(tmpdir(), 'coach-graph-'));
	worlds.push(dir);
	const origin = path.join(dir, 'origin.git');
	const seed = path.join(dir, 'seed');
	const at = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...quietGit }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
	execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
	execFileSync('git', ['init', '-q', '-b', 'main', seed]);
	const statuses = path.join(dir, 'statuses');
	writeFileSync(statuses, '');
	mkdirSync(path.join(origin, 'hooks'), { recursive: true });
	writeFileSync(path.join(origin, 'hooks/pre-receive'), mainRule(statuses));
	chmodSync(path.join(origin, 'hooks/pre-receive'), 0o755);
	const others = new Set<string>();
	at(seed, 'remote', 'add', 'origin', origin);
	const commitTo = (ref: string, files: Record<string, string>) => {
		for (const [file, text] of Object.entries(files)) {
			mkdirSync(path.dirname(path.join(seed, file)), { recursive: true });
			writeFileSync(path.join(seed, file), text);
		}
		at(seed, 'add', '-A');
		at(seed, 'commit', '-q', '-m', 'someone else');
		const sha = at(seed, 'rev-parse', 'HEAD');
		// why: someone else's commit passed its own pull request
		appendFileSync(statuses, `${sha} ci-ok success\n`);
		others.add(sha);
		at(seed, 'push', '-q', 'origin', `HEAD:refs/heads/${ref}`);
		return sha;
	};
	commitTo('main', {
		'head-coach/decisions.jsonl': seededLog,
		'verification/unattended.json': readFileSync(path.join(repo, 'verification/unattended.json'), 'utf8'),
		...Object.fromEntries(Object.entries(escapes).map(([name, escape]) => [`verification/escapes/${name}.json`, JSON.stringify(escape)]))
	});
	at(seed, 'push', '-q', 'origin', 'HEAD:refs/heads/feat/coach-batch');
	mkdirSync(path.join(dir, 'bin'));
	writeFileSync(path.join(dir, 'tick.cjs'), fakeTick);
	// why: the repo's own scripts run for real from this checkout, on the sandbox's files; only the tick, which would call a model, is a stand-in
	writeFileSync(path.join(dir, 'bin/node'), `#!/bin/sh\ncase "$1" in\n\tscripts/coach-tick.ts) shift; exec "${process.execPath}" "${dir}/tick.cjs" "$@";;\n\tscripts/*) script="$1"; shift; exec "${process.execPath}" "${repo}/$script" "$@";;\n\t*) exec "${process.execPath}" "$@";;\nesac\n`);
	writeFileSync(path.join(dir, 'gh.cjs'), fakeGh);
	writeFileSync(path.join(dir, 'bin/gh'), `#!/bin/sh\nexec "${process.execPath}" "${dir}/gh.cjs" "$@"\n`);
	for (const name of ['node', 'gh']) chmodSync(path.join(dir, 'bin', name), 0o755);
	const git = (...args: string[]) => at(origin, ...args);
	return {
		dir,
		origin,
		git,
		commitTo,
		log: () => git('show', 'main:head-coach/decisions.jsonl').split('\n').filter(Boolean).map((line) => JSON.parse(line) as DecisionRecord),
		tip: (name) => git('rev-parse', `refs/heads/${name}`),
		branches: () => git('for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n').filter((name) => name !== 'main' && name !== 'feat/coach-batch'),
		statuses,
		posted: () => readFileSync(statuses, 'utf8').split('\n').filter((line) => line && !others.has(line.split(' ')[0]!))
	};
}

interface Scenario {
	decisions?: ('applied' | 'failed')[];
	crash?: boolean;
	ci?: 'success' | 'failure' | 'cancelled';
	// why: a person cancels the whole run while CI is going
	cancelRun?: boolean;
	duringCi?: () => void;
	graph?: Workflow;
}
interface Outcome {
	conclusion: 'success' | 'failure' | 'cancelled';
	results: Record<string, Result>;
	checked: string[];
	tickCalls: string[][];
	output: string;
}

let runId = 100;
function runWorkflow(w: World, run: Run, { decisions = ['applied'], crash = false, ci: verdict = 'success', cancelRun = false, duringCi, graph = workflow }: Scenario = {}): Outcome {
	const id = String(runId++);
	const calls = path.join(w.dir, `tick-calls-${id}`);
	writeFileSync(calls, '');
	const done: NonNullable<Scope['needs']> = {};
	const checked: string[] = [];
	let cancelled = false;
	let output = '';
	const needsOf = (name: string): string[] => [graph.jobs[name]?.needs ?? []].flat();
	const ancestors = (name: string): string[] => needsOf(name).flatMap((need) => [need, ...ancestors(need)]);

	const runJob = (name: string, job: Job, scope: Scope): { result: Result; outputs: Record<string, string> } => {
		const cwd = path.join(w.dir, `${id}-${name}`);
		mkdirSync(cwd);
		const permissions = job.permissions ?? graph.permissions;
		const canWrite = permissions?.contents === 'write';
		const git = (...args: string[]) => execFileSync('git', args, { cwd, env: { ...process.env, ...quietGit }, stdio: ['ignore', 'pipe', 'pipe'] });
		const steps: NonNullable<Scope['steps']> = {};
		let ok = true;
		for (const [index, step] of (job.steps ?? []).entries()) {
			const here: Scope = { ...scope, steps, ok, cancelled };
			let outcome: Result = 'skipped';
			const outputs: Record<string, string> = {};
			if (holds(step.if, run, here)) {
				outcome = 'success';
				if (step.uses?.startsWith('actions/checkout@')) {
					const input = fillAll(step.with, run, here);
					const ref = input.ref || run.ref;
					git('init', '-q');
					git('remote', 'add', 'origin', `file://${w.origin}`);
					if (!canWrite) git('remote', 'set-url', '--push', 'origin', '/read-only-token');
					git('fetch', '-q', ...(input['fetch-depth'] === '0' ? [] : ['--depth=1']), 'origin', ref);
					git('checkout', '-q', 'FETCH_HEAD');
				} else if (step.run) {
					const script = path.join(w.dir, `${id}-${name}-${index}.sh`);
					const outputFile = `${script}.out`;
					writeFileSync(script, fill(step.run, run, here));
					writeFileSync(outputFile, '');
					const { status, stdout, stderr } = spawnSync('bash', ['-e', script], {
						cwd,
						encoding: 'utf8',
						env: {
							PATH: `${path.join(w.dir, 'bin')}:${process.env.PATH}`,
							HOME: w.dir,
							GIT_CONFIG_GLOBAL: '/dev/null',
							GIT_CONFIG_NOSYSTEM: '1',
							GITHUB_OUTPUT: outputFile,
							GITHUB_RUN_ID: id,
							GITHUB_RUN_ATTEMPT: '1',
							GITHUB_SERVER_URL: 'https://github.com',
							GITHUB_REPOSITORY: 'jasontd92/golden-hour',
							CAN_WRITE: canWrite ? 'yes' : 'no',
							CAN_POST: permissions?.statuses === 'write' ? 'yes' : 'no',
							ORIGIN: w.origin,
							STATUSES: w.statuses,
							FAKE_TICK: JSON.stringify({ calls, decisions, crash, week: coachWeek4 }),
							...fillAll(job.env, run, here),
							...fillAll(step.env, run, here)
						}
					});
					output += `--- ${name}: ${step.name ?? step.run} (exit ${status})\n${stdout}${stderr}`;
					for (const line of readFileSync(outputFile, 'utf8').split('\n').filter(Boolean)) outputs[line.slice(0, line.indexOf('='))] = line.slice(line.indexOf('=') + 1);
					if (status !== 0) outcome = 'failure';
				} else if (step.uses !== './.github/actions/setup') throw new Error(`${name}: this harness does not know ${step.uses}`);
			}
			if (outcome === 'failure' && !step['continue-on-error']) ok = false;
			if (step.id) steps[step.id] = { outcome, outputs };
		}
		return { result: ok ? 'success' : 'failure', outputs: fillAll(job.outputs, run, { ...scope, steps }) };
	};

	const waiting = Object.keys(graph.jobs);
	while (waiting.length > 0) {
		const name = waiting.splice(waiting.findIndex((job) => needsOf(job).every((need) => need in done)), 1)[0]!;
		const job = graph.jobs[name]!;
		const scope: Scope = { needs: Object.fromEntries(needsOf(name).map((need) => [need, done[need]!])), ok: ancestors(name).every((need) => done[need]!.result === 'success'), cancelled };
		if (!holds(job.if, run, scope)) done[name] = { result: 'skipped', outputs: {} };
		else if (job.uses === './.github/workflows/ci.yml') {
			const ref = fill(job.with?.ref, run, scope);
			checked.push(ref);
			w.git('cat-file', '-e', `${ref}^{commit}`);
			duringCi?.();
			cancelled = cancelRun;
			done[name] = { result: cancelRun ? 'cancelled' : verdict, outputs: {} };
		} else if (job.uses) throw new Error(`${name}: this harness does not know ${job.uses}`);
		else done[name] = runJob(name, job, scope);
	}
	const results = Object.fromEntries(Object.entries(done).map(([name, { result }]) => [name, result]));
	const all = Object.values(results);
	return {
		conclusion: cancelled ? 'cancelled' : all.includes('failure') ? 'failure' : all.includes('cancelled') ? 'cancelled' : 'success',
		results,
		checked,
		tickCalls: readFileSync(calls, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as string[]),
		output
	};
}

const changedOnMain = (w: World, since: string) => w.git('diff', '--name-only', since, 'main').split('\n').filter(Boolean);
const openEscape = { at: '2026-12-18T06:24:50.813Z', what: 'a revision fails the publish check', found_by: 'smoke-run', should_have_caught: 'evals', on: 'coach-tick' };

describe('claim W1: nothing the model wrote reaches main except the exact commit on which CI passed', () => {
	const publishes = (name: string) => name === 'scheduled on main' || name === 'dispatched on main, real';
	const offers = (name: string) => publishes(name) || name === 'dispatched from a branch, real';

	for (const [name, run] of Object.entries(runs)) {
		it(`${name}, CI green: ${publishes(name) ? 'main becomes the commit CI checked' : 'main does not move'}${offers(name) ? '' : ' and no candidate is pushed'} (rules out a push before or around CI, a commit made after CI, or a guard that forgets the branch, the smoke flag or the dry run, or stops the schedule)`, () => {
			const w = world();
			const before = w.tip('main');
			const out = runWorkflow(w, run);
			expect(out.conclusion, out.output).toBe('success');
			expect(out.tickCalls).toHaveLength(1);
			expect(out.checked).toHaveLength(offers(name) ? 1 : 0);
			if (publishes(name)) {
				expect(w.tip('main')).toBe(out.checked[0]);
				expect(w.git('rev-parse', 'main^')).toBe(before);
				expect(changedOnMain(w, before)).toEqual(['head-coach/changes/2026-12-18-w04-week.json', 'head-coach/decisions.jsonl', 'head-coach/weeks/week-04.json']);
			} else expect(w.tip('main')).toBe(before);
			expect(w.posted(), 'ci-ok only on the commit CI passed, and only from main').toEqual(publishes(name) ? [`${out.checked[0]} ci-ok success`] : []);
			expect(w.branches(), 'a candidate that passed is tidied away').toEqual([]);
		}, 60_000);
	}

	it.each(['failure', 'cancelled'] as const)('CI ends as %s on main: main gains one line in decisions.jsonl and nothing else, saying the applied decision failed, why and where (rules out publishing anyway, losing the log entry, handling only "failure" when a timeout ends as cancelled, or a log that points at a change main does not have)', (verdict) => {
		const w = world();
		const before = w.tip('main');
		const out = runWorkflow(w, scheduled, { ci: verdict });
		expect(out.conclusion, out.output).toBe(verdict);
		expect(changedOnMain(w, before)).toEqual(['head-coach/decisions.jsonl']);
		expect(w.git('show', 'main:head-coach/decisions.jsonl').startsWith(seededLog.trim())).toBe(true);
		const added = w.log().slice(1);
		expect(added).toEqual([expect.objectContaining({ fingerprint: 'fp-rewrite-week', outcome: 'failed', costUsd: 0.09, attempts: 2, error: expect.stringMatching(/CI.*\/jasontd92\/golden-hour\/actions\/runs\/\d+/) })]);
		expect(added[0]).not.toHaveProperty('change');
		expect(added[0]).not.toHaveProperty('dose');
		expect(w.posted(), 'ci-ok on the log commit alone, never on the refused candidate').toEqual([`${w.tip('main')} ci-ok success`]);
		expect(w.tip('main')).not.toBe(out.checked[0]);
		expect(w.branches().map(w.tip), 'the refused candidate is kept to reproduce from, and the branch that carried the log commit is gone').toEqual(out.checked);
	}, 60_000);

	it('CI refusing the same decision twice: the Coach screen says it will try tomorrow, then that it stopped, and the tick counts it handled only after the second (rules out a refusal that leaves no failure, so the same answer is paid for every day)', () => {
		const w = world();
		const shown = () => coachUpdates(w.log().slice(1), {}).map(({ outcome, retry, week }) => ({ outcome, retry, week }));
		runWorkflow(w, scheduled, { ci: 'failure' });
		expect(shown()).toEqual([{ outcome: 'failed', retry: 'tomorrow', week: 4 }]);
		expect(handledFingerprints(w.log())).not.toContain('fp-rewrite-week');
		runWorkflow(w, scheduled, { ci: 'failure' });
		expect(w.log()).toHaveLength(3);
		expect(shown()).toEqual([{ outcome: 'failed', retry: 'stopped', week: 4 }]);
		expect(handledFingerprints(w.log())).toContain('fp-rewrite-week');
	}, 60_000);

	it.each([
		['a branch, CI red', runs['dispatched from a branch, real'], { ci: 'failure' }],
		['a person cancelling the run during CI', scheduled, { cancelRun: true }],
		['nothing to decide', scheduled, { decisions: [] }],
		['a tick that crashes before it decides', scheduled, { crash: true }]
	] as [string, Run, Scenario][])('%s: main does not move (rules out logging a branch run\'s refusal on main, or publishing a run nobody let finish)', (_, run, scenario) => {
		const w = world();
		const before = w.tip('main');
		const out = runWorkflow(w, run, scenario);
		expect(w.tip('main'), out.output).toBe(before);
		expect(w.posted()).toEqual([]);
		expect(out.conclusion).toBe(scenario.crash || scenario.ci === 'failure' ? 'failure' : scenario.cancelRun ? 'cancelled' : 'success');
	}, 60_000);

	it('main moving while CI runs: the push is refused, the run is red and the other commit stands (rules out a forced push, or a rebase that publishes a commit CI never saw)', () => {
		const w = world();
		let theirs = '';
		const out = runWorkflow(w, scheduled, { duringCi: () => { theirs = w.commitTo('main', { 'README.md': 'a merge\n' }); } });
		expect(w.tip('main')).toBe(theirs);
		expect(out.conclusion).toBe('failure');
	}, 60_000);

	it.each([[['failed']], [['applied', 'failed']]] as ['applied' | 'failed'][][])('decisions %j, CI green: the run is red, and main still takes the checked commit with every log entry (rules out a failed decision that turns no run red, or whose log entry is lost and so never counts towards stopping)', (decisions) => {
		const w = world();
		const out = runWorkflow(w, scheduled, { decisions });
		expect(out.conclusion, out.output).toBe('failure');
		expect(w.tip('main')).toBe(out.checked[0]);
		expect(w.log().slice(1).map((r) => r.outcome)).toEqual(decisions);
	}, 60_000);

	it('one decision applied and one failed, CI red: both are logged as failed, and the one that had already failed keeps its own error (rules out overwriting the real reason with "CI refused")', () => {
		const w = world();
		const before = w.tip('main');
		runWorkflow(w, scheduled, { decisions: ['applied', 'failed'], ci: 'failure' });
		expect(changedOnMain(w, before)).toEqual(['head-coach/decisions.jsonl']);
		expect(w.log().slice(1)).toEqual([expect.objectContaining({ outcome: 'failed', error: expect.stringContaining('CI refused') }), expect.objectContaining({ outcome: 'failed', error: 'the tick own error' })]);
	}, 60_000);
});

describe('claim W5: the tick publishes under main\'s rule, not around it', () => {
	const changed = (change: (jobs: Record<string, Job>) => void) => {
		const graph = structuredClone(workflow);
		change(graph.jobs);
		return graph;
	};
	const rewrite = (job: Job, from: RegExp, to: string) => {
		const step = job.steps?.find((s) => s.run && from.test(s.run));
		if (!step) throw new Error(`the text to break is gone: ${from}`);
		step.run = step.run!.replace(from, () => to);
	};

	it.each<[string, (job: Job) => void]>([
		['posts no ci-ok', (job) => rewrite(job, /^gh api .*statuses.*$/m, 'true')],
		['may not write statuses', (job) => { delete job.permissions!.statuses; }],
		['has no token for gh', (job) => { delete job.env!.GH_TOKEN; }],
		['posts it under another name', (job) => rewrite(job, /context=ci-ok/, 'context=ci')],
		['posts it as a failure', (job) => rewrite(job, /state=success/, 'state=failure')],
		['posts it on the commit before', (job) => rewrite(job, /statuses\/(\$CANDIDATE|\$\(git rev-parse HEAD\))/, 'statuses/$(git rev-parse HEAD^)')]
	])('a job that %s moves main neither for a green week nor for a refusal, and the run is red (rules out a fake origin that lets anything through, so the claims above would prove nothing)', (_, breakIt) => {
		for (const [name, verdict] of [['publish', 'success'], ['refuse', 'failure']] as const) {
			const w = world();
			const before = w.tip('main');
			const out = runWorkflow(w, scheduled, { ci: verdict, graph: changed((jobs) => breakIt(jobs[name]!)) });
			expect(out.results[name], out.output).toBe('failure');
			expect(out.conclusion).toBe('failure');
			expect(w.tip('main')).toBe(before);
		}
	}, 60_000);

	it('ci-ok for a refusal whose commit is not on GitHub yet is refused, and main does not move (rules out a rehearsal that forgives the wrong order)', () => {
		const w = world();
		const before = w.tip('main');
		const out = runWorkflow(w, scheduled, { ci: 'failure', graph: changed((jobs) => rewrite(jobs.refuse!, /^git push origin "HEAD:.*$/m, 'true')) });
		expect(out.output).toContain('422: no commit found');
		expect(w.tip('main')).toBe(before);
	}, 60_000);
});

describe('claim W3: an open escape stops main\'s real tick before a model is paid, and nothing else', () => {
	for (const [name, run] of Object.entries(runs)) {
		const stopped = name === 'scheduled on main' || name === 'dispatched on main, real';
		it(`${name}, escape open: the tick ${stopped ? 'is never started and the run is red' : 'goes on'} (rules out a gate after the model call, one that only warns, or one that blocks the runs a fix is tried on)`, () => {
			const w = world({ open: openEscape });
			const before = w.tip('main');
			const out = runWorkflow(w, run);
			expect(out.tickCalls, out.output).toHaveLength(stopped ? 0 : 1);
			expect(out.conclusion).toBe(stopped ? 'failure' : 'success');
			expect(w.tip('main')).toBe(before);
		}, 60_000);
	}
});

describe('claim W4: the CI the coach\'s commit passes is the CI a merge to main gets', () => {
	const sha = '162d86b0000000000000000000000000000000ab';
	const ran = (run: Run) => {
		const scope: Scope = { needs: { checks: { result: 'success', outputs: {} }, e2e: { result: 'success', outputs: {} } }, steps: { setup: { outcome: 'success', outputs: {} } } };
		return Object.fromEntries(
			Object.entries(ci.jobs)
				.filter(([, job]) => holds(job.if, run, scope))
				.map(([name, job]) => [name, (job.steps ?? []).filter((s) => holds(s.if, run, scope))])
		);
	};
	const commands = (jobs: Record<string, Step[]>) => Object.fromEntries(Object.entries(jobs).map(([name, steps]) => [name, steps.flatMap((s) => s.run ?? [])]));
	const merged = commands(ran({ ref: main, event: 'push', inputs: {} }));

	// why: a called workflow keeps its caller's event, so nothing in ci.yml may depend on being a push
	it.each(['schedule', 'workflow_dispatch'])('called from a %s run, it runs every job and command a push to main runs, browser tests included (rules out a job skipped because the event is not a push, which counts as a pass)', (event) => {
		expect(commands(ran({ ref: main, event, inputs: { ref: sha } }))).toEqual(merged);
		expect(Object.keys(merged).sort()).toEqual(['bundle-budget', 'checks', 'ci-ok', 'e2e', 'sync-proof']);
		expect(merged.checks).toEqual(expect.arrayContaining(['pnpm typecheck', 'pnpm lint', 'pnpm policy', 'pnpm test:unit']));
		expect(merged['bundle-budget']).toEqual(expect.arrayContaining(['pnpm build', 'node scripts/budgets.ts']));
		expect(merged.e2e).toContain('pnpm test:e2e');
		expect(merged['sync-proof']).toContain('node scripts/sync-mutants.ts');
	});

	it('each of those jobs checks out the commit it was given, and no job or step may fail quietly (rules out testing main instead of the candidate, or continue-on-error)', () => {
		const run: Run = { ref: main, event: 'schedule', inputs: { ref: sha } };
		for (const [name, steps] of Object.entries(ran(run))) {
			// why: ci-ok reads only the other jobs' results
			expect(steps.filter((s) => s.uses?.startsWith('actions/checkout@')).map((s) => fill(s.with?.ref, run)), name).toEqual(name === 'ci-ok' ? [] : [sha]);
			expect([ci.jobs[name]!, ...steps].filter((s) => s['continue-on-error']), name).toEqual([]);
		}
	});

	it('on a pull request, and only there, the checks job runs the escape gate over its whole range, with the history to read it, and may not fail quietly (rules out a gate command that works but that CI never calls)', () => {
		const pr: Run = { ref: 'refs/pull/1/merge', event: 'pull_request', inputs: {}, payload: { pull_request: { base: { sha: 'base' }, head: { sha: 'head' } } } };
		const gates = (run: Run) => (ran(run).checks ?? []).filter((s) => s.run?.includes('ledger.ts gate'));
		expect(gates(pr).map((s) => fill(s.run, pr))).toEqual(['node scripts/ledger.ts gate --changed "base...head"']);
		expect(gates(pr)[0]).not.toHaveProperty('continue-on-error');
		expect(ci.jobs.checks).not.toHaveProperty('continue-on-error');
		expect(fill(ran(pr).checks!.find((s) => s.uses?.startsWith('actions/checkout@'))!.with?.['fetch-depth'], pr)).toBe('0');
		expect(gates({ ref: main, event: 'push', inputs: {} })).toEqual([]);
	});

	it('the calling job grants every permission a job in ci.yml asks for (rules out GitHub refusing to start the workflow at all, so the daily tick never runs)', () => {
		const granted = Object.values(workflow.jobs).find((job) => job.uses === './.github/workflows/ci.yml')?.permissions ?? {};
		const rank = (level: string | undefined) => ['read', 'write'].indexOf(level ?? '');
		const asked = Object.values(ci.jobs).flatMap((job) => Object.entries(job.permissions ?? ci.permissions ?? {}));
		expect(asked.filter(([scope, level]) => rank(granted[scope]) < rank(level))).toEqual([]);
	});
});

describe('claim W6: ci-ok reports on every run, and passes only when every job that judges the commit passed', () => {
	const ciOk = ci.jobs['ci-ok']!;
	// why: evidence only posts screenshots; any other job added to ci.yml counts as judging until it is named here
	const judging = Object.keys(ci.jobs).filter((name) => name !== 'ci-ok' && name !== 'evidence');
	const pr: Run = { ref: 'refs/pull/1/merge', event: 'pull_request', inputs: {} };
	const contexts: [string, Run, string][] = [
		['a pull request that changes nothing rendered', pr, ''],
		['a pull request that changes what is rendered', pr, 'run'],
		['a push to main', { ref: main, event: 'push', inputs: {} }, ''],
		['the scheduled coach tick', { ref: main, event: 'schedule', inputs: { ref: 'abc' } }, ''],
		['a dispatched coach tick', { ref: main, event: 'workflow_dispatch', inputs: { ref: 'abc' } }, '']
	];
	const every = (names: string[]) =>
		names.reduce<Record<string, Result>[]>((all, name) => all.flatMap((some) => (['success', 'failure', 'cancelled', 'skipped'] as const).map((result) => ({ ...some, [name]: result }))), [{}]);
	const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;
	// why: one bash forks a subshell per combination; starting a process for each of the thousands of them takes most of a minute
	const verdicts = (run: Run, all: Record<string, Result>[], rendered: string): boolean[] => {
		const cases = all.map((results) => {
			const scope: Scope = {
				needs: Object.fromEntries([ciOk.needs ?? []].flat().map((name) => [name, { result: results[name]!, outputs: { e2e: name === 'checks' ? rendered : '' } }]))
			};
			const steps = ciOk.steps!.flatMap((step) => {
				if (!step.run) throw new Error(`this harness does not know ${step.uses}`);
				if (!holds(step.if, run, scope)) return [];
				const env = Object.entries({ ...fillAll(ciOk.env, run, scope), ...fillAll(step.env, run, scope) }).map(([k, v]) => `export ${k}=${quoted(v)}`);
				return [['( set -e', ...env, fill(step.run, run, scope), ') >/dev/null', '[ $? = 0 ] || ok=false'].join('\n')];
			});
			return ['ok=true', ...steps, 'echo $ok', ''].join('\n');
		});
		const { stdout, status } = spawnSync('bash', [], { input: cases.join(''), encoding: 'utf8', env: { PATH: process.env.PATH } });
		const answers = stdout.trim().split('\n');
		if (status !== 0 || answers.length !== all.length || answers.some((a) => a !== 'true' && a !== 'false')) throw new Error(`ci-ok gave ${answers.length} answers to ${all.length} combinations`);
		return answers.map((answer) => answer === 'true');
	};

	it('its check is named ci-ok, it starts even when a job failed or the run was cancelled, and it cannot fail quietly (rules out a required check that never reports, or a red one shown green)', () => {
		expect(ciOk.name ?? 'ci-ok').toBe('ci-ok');
		for (const cancelled of [false, true]) expect(holds(ciOk.if, pr, { ok: false, cancelled })).toBe(true);
		expect([ciOk, ...ciOk.steps!].filter((s) => s['continue-on-error'])).toEqual([]);
	});

	it('it waits for every job that judges the commit (rules out a job added later that main never requires)', () => {
		expect([ciOk.needs].flat().sort()).toEqual([...judging].sort());
	});

	it.each(contexts)('%s: over every combination of results, it passes only when all passed, except that browser tests may be skipped on a pull request that changes nothing rendered, and the busy calendar is skipped off a pull request (rules out reading only "failure", counting a skipped or cancelled job as a pass, excusing skipped browser tests on main, in the tick or where something rendered changed, excusing a skipped busy calendar on a pull request, or refusing every push and tick for that skip)', (_, run, rendered) => {
		expect(judging).toContain('busy-calendar');
		// why: the job cannot run off a pull request, so what ci-ok would say of its success there is nobody's claim
		const combinations = every(judging).filter((results) => run === pr || results['busy-calendar'] !== 'success');
		const answers = verdicts(run, combinations, rendered);
		const wrong = combinations.filter((results, i) => {
			const others = judging.every((name) => name === 'e2e' || results[name] === (name === 'busy-calendar' && run !== pr ? 'skipped' : 'success'));
			const excused = run === pr && rendered === '' && results.e2e === 'skipped';
			return answers[i] !== (others && (results.e2e === 'success' || excused));
		});
		expect(wrong).toEqual([]);
		expect(answers).toContain(true);
	}, 60_000);

	const scopeStep = (gh: string) => {
		const dir = mkdtempSync(path.join(tmpdir(), 'e2e-scope-'));
		worlds.push(dir);
		const step: Step & { shell?: string } = ci.jobs.checks!.steps!.find((s) => s.id === 'e2e-scope')!;
		writeFileSync(path.join(dir, 'gh'), `#!/bin/sh\n${gh}\n`);
		chmodSync(path.join(dir, 'gh'), 0o755);
		const output = path.join(dir, 'out');
		writeFileSync(output, '');
		// why: GitHub runs a step that names no shell with bash -e and no pipefail
		const { status } = spawnSync('bash', [...(step.shell === 'bash' ? ['-eo', 'pipefail'] : ['-e']), '-c', step.run!], {
			env: { PATH: `${dir}:${process.env.PATH}`, PR: '1', GH_TOKEN: 'fixture', GITHUB_REPOSITORY: 'jasontd92/golden-hour', GITHUB_OUTPUT: output }
		});
		return { status, output: readFileSync(output, 'utf8') };
	};
	const changing = (file: string) => scopeStep(`case "$2" in */files) echo ${file};; esac`);

	it('the checks job says "run" for a file that is rendered and nothing for a docs file (rules out an excuse that never applies, or always does)', () => {
		expect(changing('src/routes/+page.svelte')).toEqual({ status: 0, output: 'run=run\n' });
		expect(changing('team/protocol.md')).toEqual({ status: 0, output: 'run=\n' });
	});

	// why: on an HTTP error gh prints the error's body to stdout, where the file names go, and exits 1; a later page can fail after earlier ones were printed
	it.each([
		['refuses the request', `echo '{"message":"Server Error","status":"502"}'; exit 1`],
		['fails after a first page of docs files', 'echo team/protocol.md; exit 1']
	])('when the listing of the pull request\'s files %s, the checks job fails and gives no answer (rules out an API error that reads as "nothing rendered changed", skips the browser tests and still passes ci-ok)', (_, answer) => {
		const { status, output } = scopeStep(`case "$2" in */files) ${answer};; esac`);
		expect(status).not.toBe(0);
		expect(output).toBe('');
	});

	// why: gh is still writing when grep has its match and leaves, so gh dies of a closed pipe
	it.each([
		['screenshots', 'run=run\n'],
		['no-screenshots', 'run=\n']
	])('a docs-only pull request labelled %s, with more labels after it, gives %j (rules out pipefail set before the label lookup, where grep leaving early loses --all, or a label matched by part of its name)', (label, output) => {
		expect(scopeStep(`case "$2" in */labels) echo ${label}; sleep 0.3; echo ceo-review; echo ci;; */files) echo team/protocol.md;; esac`)).toEqual({ status: 0, output });
	});
});

describe('claim W7: a pull request that changes code, tests or their data runs the unit tests on a busy head-coach/', () => {
	const job = ci.jobs['busy-calendar']!;
	const scopeAt = job.steps!.findIndex((s) => s.id === 'scope');
	// why: neither the developer's git settings nor a GIT_DIR from a hook may reach the scratch repositories
	const gitEnv = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
	const git = (dir: string, ...args: string[]) => {
		const { status, stdout, stderr } = spawnSync('git', ['-c', 'user.name=oracle', '-c', 'user.email=oracle@example.com', ...args], { cwd: dir, encoding: 'utf8', env: gitEnv });
		if (status !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`);
		return stdout.trim();
	};
	const commit = (dir: string, files: string[], text: string) => {
		for (const file of files) {
			mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
			writeFileSync(path.join(dir, file), text);
		}
		git(dir, 'add', '-A');
		git(dir, 'commit', '-qm', text);
		return git(dir, 'rev-parse', 'HEAD');
	};
	const pull = (base: string, head: string): Run => ({ ref: 'refs/pull/1/merge', event: 'pull_request', inputs: {}, payload: { pull_request: { base: { sha: base }, head: { sha: head } } } });
	const world = () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'busy-scope-'));
		worlds.push(dir);
		git(dir, 'init', '-q', '-b', 'main');
		return { dir, start: commit(dir, ['src/app.ts', 'team/protocol.md'], 'start') };
	};
	// why: the job's own shell decides, on a real repository, and its answer decides which of its later steps run
	const jobOn = (dir: string, run: Run) => {
		const output = path.join(dir, '.git/scope-output');
		writeFileSync(output, '');
		const { status } = spawnSync('bash', ['-e', '-c', fill(job.steps![scopeAt]!.run, run)], { cwd: dir, env: { ...gitEnv, GITHUB_OUTPUT: output } });
		const outputs = Object.fromEntries(readFileSync(output, 'utf8').split('\n').filter(Boolean).map((line) => line.split('=') as [string, string]));
		const scope: Scope = { ok: status === 0, steps: { scope: { outcome: status === 0 ? 'success' : 'failure', outputs } } };
		return { passed: status === 0, steps: job.steps!.slice(scopeAt + 1).filter((s) => holds(s.if, run, scope)).map((s) => s.run ?? s.uses) };
	};
	const changing = (...files: string[]) => {
		const { dir, start } = world();
		return jobOn(dir, pull(start, commit(dir, files, 'change')));
	};
	const suite = { passed: true, steps: ['./.github/actions/setup', 'node scripts/busy-head-coach.ts', 'pnpm test:unit'] };
	const nothing = { passed: true, steps: [] };

	it('it runs on a pull request and on nothing else, with the history its range needs, and may not fail quietly (rules out a second suite on every tick, a shallow checkout, or continue-on-error)', () => {
		expect(holds(job.if, pull('a', 'b'), {})).toBe(true);
		for (const event of ['push', 'schedule', 'workflow_dispatch']) for (const ref of ['', 'abc']) expect(holds(job.if, { ref: main, event, inputs: { ref } }, {}), event).toBe(false);
		expect(job.steps!.slice(0, scopeAt).map((s) => [s.uses?.split('@')[0], s.with?.['fetch-depth']])).toEqual([['actions/checkout', 0]]);
		expect([job, ...job.steps!].filter((s) => s['continue-on-error'])).toEqual([]);
	});

	it.each([
		'src/lib/domain/dose.ts',
		'scripts/locations-pull.spec.ts',
		'scripts/fixtures/coach-tick/records-2026-12-17.json',
		'e2e/today.e2e.ts',
		'lint/rules.spec.ts',
		'evals/round.json',
		'plan/week-05.json',
		'schemas/plan-week.json',
		'data/normalized/sessions.json',
		'.github/workflows/ci.yml',
		'package.json',
		'pnpm-lock.yaml',
		'vite.config.ts',
		'features.yaml'
	])('%s: it sets up, writes the busy head-coach/, then runs the unit tests (rules out a list that misses code or data, or tests that run on the live calendar)', (file) => {
		expect(changing(file)).toEqual(suite);
	});

	it.each([
		['drizzle/0009_hold_seconds.sql', 'src/lib/server/db/migrate.spec.ts'],
		['prompts/head-coach.md', 'scripts/head-coach/record.spec.ts'],
		['static/manifest.webmanifest', 'src/pwa.spec.ts'],
		['verification/unattended.json', 'scripts/unattended.spec.ts']
	])('%s, which %s reads, runs the suite too (rules out skipping a file the unit tests read as if it were docs)', (file, reader) => {
		expect(existsSync(path.join(repo, file))).toBe(true);
		expect(readFileSync(path.join(repo, reader), 'utf8')).toContain(`${file.split('/')[0]}/`);
		expect(changing(file)).toEqual(suite);
	});

	// why: the paths a push to main skips CI for are this repo's own definition of docs
	const docs = (ci as unknown as { on: { push: { 'paths-ignore': string[] } } }).on.push['paths-ignore'].map((glob) => glob.replace('**', 'notes.md'));
	it.each([...docs, 'DESIGN.md', 'AGENTS.md'])('a pull request that changes only %s passes without setting up or running the suite (rules out paying for the suite on docs)', (file) => {
		expect(changing(file)).toEqual(nothing);
	});

	it('one code file among many docs runs the suite (rules out reading only the first file, or needing every file to be code)', () => {
		expect(changing(...Array.from({ length: 40 }, (_, i) => `profiles/notes-${i}.md`), 'src/lib/domain/dose.ts', 'team/protocol.md')).toEqual(suite);
	});

	it('code that landed on main after a docs branch left it does not count (rules out comparing the two tips instead of what the pull request changed)', () => {
		const { dir, start } = world();
		const base = commit(dir, ['src/app.ts'], 'main moved');
		git(dir, 'checkout', '-q', '-b', 'docs', start);
		expect(jobOn(dir, pull(base, commit(dir, ['team/protocol.md'], 'docs')))).toEqual(nothing);
	});

	it('when the changed files cannot be listed, the job fails (rules out a git error that reads as "nothing changed" and lets the pull request through)', () => {
		const { dir, start } = world();
		expect(jobOn(dir, pull('0'.repeat(40), start))).toEqual({ passed: false, steps: [] });
	});
});

describe('claim W2: the workflow passes --smoke through, and smoke calls the model', () => {
	it('a smoke dispatch runs the tick with --smoke and without --dry-run, even with dry-run at its default true (rules out a smoke run that is silently a dry run)', () => {
		const args = shellArgs(runs['dispatched on main, smoke (dry-run left at its default)']!);
		expect(args).toContain('--smoke');
		expect(args).not.toContain('--dry-run');
	});

	it('claim 10: every scheduled run asks with --nightly and no dispatched one does, whatever its inputs (rules out a manual run refused by day, or a late scheduled one that acts at noon)', () => {
		for (const [name, run] of Object.entries(runs)) expect(shellArgs(run).includes('--nightly'), name).toBe(name === 'scheduled on main');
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
