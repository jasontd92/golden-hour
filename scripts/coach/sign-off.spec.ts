import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { lengthenTempo, longMetcon, signedSandbox, signEverything, tempo, week3, type Sandbox } from '../fixtures/coach/sandbox.ts';

let base: Sandbox;
beforeAll(() => {
	base = signedSandbox();
}, 60_000);

const fresh = () => base.clone();
const slow = { timeout: 60_000 };

describe('claim 1: only a change to the rendered text needs a re-sign', () => {
	it('whitespace-only source edits leave every unit signed (rules out hashing the source file)', slow, () => {
		const sb = fresh();
		sb.edit(week3, '**Why:** FIRST', '**Why:**   FIRST');
		sb.edit(week3, '\n\n## Thu 12-17', '\n\n\n\n## Thu 12-17');
		sb.edit(week3, 'easy miles after the tempo.', 'easy miles after the tempo.   ');
		expect(sb.unsigned()).toStrictEqual([]);
		expect(sb.coach('check').status).toBe(0);
		expect(sb.coach('open', 'r1').status).not.toBe(0);
	});

	it('a source edit the app never shows (a planning-only Why) needs no re-sign (rules out hashing the parsed source)', slow, () => {
		const sb = fresh();
		sb.edit(week3, 'is shorter than its 3-4', 'is a bit shorter than its 3-4');
		expect(sb.unsigned()).toStrictEqual([]);
	});

	it('a rendered change un-signs exactly the units showing it, for their owners (rules out ignoring it, or flagging everything)', slow, () => {
		const sb = fresh();
		lengthenTempo(sb);
		const check = sb.coach('check');
		expect(check.status).not.toBe(0);
		expect(sb.unsigned()).toStrictEqual([`${tempo}|first`, 'week:03|glassman']);
	});

	it('a rules-section change needs every coach who owns that section (rules out asking only the first owner)', slow, () => {
		const sb = fresh();
		sb.edit('plan/rules.json', 'first run easy, 70% of the miles, at most 25 min.', 'first run easy, 70% of the miles, at most 20 min.');
		expect(sb.unsigned()).toStrictEqual(['rules:Runs: sick|first', 'rules:Runs: sick|seiler']);
	});

	it('a deferral lets check pass only for that exact text (rules out deferring a unit forever)', slow, () => {
		const sb = fresh();
		sb.edit(week3, 'relaxed pick-ups', 'loose pick-ups');
		expect(sb.unsigned()).toStrictEqual([`${tempo}|first`]);
		expect(sb.coach('defer', tempo, 'first', 'next', 'round').status).toBe(0);
		const passed = sb.coach('check');
		expect(passed.status).toBe(0);
		expect(passed.out).toMatch(/1 deferred/);
		sb.edit(week3, 'loose pick-ups', 'light pick-ups');
		expect(sb.unsigned()).toStrictEqual([`${tempo}|first`]);
	});

	it('the signed sandbox has every unit signed and none deferred, even when committed data holds deferrals (rules out trusting check, which passes deferred units)', slow, () => {
		const sb = fresh();
		expect(sb.coach('status').stdout).toMatch(/^\d+ signed, 0 unsigned, 0 deferred$/m);
		expect((JSON.parse(sb.read('team/evo5/signatures.json')) as { deferred: object }).deferred).toStrictEqual({});
	});

	it('defer refuses a coach who does not own the unit (rules out a silent deferral for anyone)', slow, () => {
		const sb = fresh();
		sb.edit(week3, 'relaxed pick-ups', 'loose pick-ups');
		expect(sb.coach('defer', tempo, 'seiler', 'not', 'mine').status).not.toBe(0);
		expect(sb.unsigned()).toStrictEqual([`${tempo}|first`]);
	});
});

describe('claim 2: who is asked', () => {
	it('a wording-only edit goes to the owner only (rules out sending every change to watchers)', slow, () => {
		const sb = fresh();
		sb.edit(week3, 'relaxed pick-ups', 'loose pick-ups');
		expect(sb.coach('open', 'r1').status).toBe(0);
		expect(sb.asked('r1')).toStrictEqual({ first: [tempo] });
	});

	it('a number change goes to the owner and the coaches whose declared watch matches: Wednesday conditioning -> Hinshaw, Seiler (rules out owner-only routing)', slow, () => {
		const sb = fresh();
		lengthenTempo(sb);
		expect(sb.coach('open', 'r1').status).toBe(0);
		expect(sb.askedOn('r1', tempo)).toStrictEqual(['first', 'hinshaw', 'seiler']);
	});

	it('a Monday metcon work change goes to Wendler (Mon metcon) and Seiler, not Hinshaw (his metcon watch needs a run) (rules out routing by kind alone)', slow, () => {
		const sb = fresh();
		sb.edit(week3, '20 min AMRAP: 0.3 mi bike', '20 min AMRAP: 0.4 mi bike');
		expect(sb.coach('open', 'r1').status).toBe(0);
		expect(sb.askedOn('r1', longMetcon)).toStrictEqual(['glassman', 'seiler', 'wendler']);
	});

	it('removing a guarded word ("stop") is a work change even with every number the same (rules out a numbers-only classifier)', slow, () => {
		const sb = fresh();
		sb.edit(week3, 'Pain: stop.', 'Pain: walk it off.');
		expect(sb.coach('open', 'r1').status).toBe(0);
		expect(sb.askedOn('r1', tempo)).toStrictEqual(['first', 'hinshaw', 'seiler']);
	});

	it('a wording-only edit to a watched metcon still goes to its owner only', slow, () => {
		const sb = fresh();
		sb.edit(week3, 'Target even rounds;', 'Keep the rounds even;');
		expect(sb.coach('open', 'r1').status).toBe(0);
		expect(sb.askedOn('r1', longMetcon)).toStrictEqual(['glassman']);
	});

	it('the week view goes to the judge only, and an ordinary block edit does not wake the judge (rules out the judge as switchboard)', slow, () => {
		const sb = fresh();
		lengthenTempo(sb);
		expect(sb.coach('open', 'r1').status).toBe(0);
		expect(sb.askedOn('r1', 'week:03')).toStrictEqual(['glassman']);
		expect(sb.askedOn('r1', tempo)).not.toContain('glassman');
		expect(Object.keys(sb.asked('r1')).toSorted()).toStrictEqual(['first', 'glassman', 'hinshaw', 'seiler']);
	});

	it('a month view change goes to the judge only', slow, () => {
		const sb = fresh();
		// why: more running minutes in week 3 change the month 1 summary, and stay lint-clean
		sb.edit(week3, '**Minutes:** about 23-25.', '**Minutes:** about 26-28.');
		const unsigned = sb.unsigned();
		expect(unsigned.filter((u) => u.startsWith('month:'))).toStrictEqual(['month:1|glassman']);
		expect(sb.coach('open', 'r1').status).toBe(0);
		expect(sb.askedOn('r1', 'month:1')).toStrictEqual(['glassman']);
	});

	it('the wake order puts the judge last', slow, () => {
		const sb = fresh();
		lengthenTempo(sb);
		const out = sb.coach('open', 'r1').stdout;
		const order = /Glassman last: (.+)$/m.exec(out)?.[1]?.split(', ');
		expect(order?.at(-1)).toBe('Glassman');
		expect(order?.toSorted()).toStrictEqual(['FIRST', 'Glassman', 'Hinshaw', 'Seiler']);
	});
});

describe('claim 3: entering results un-signs nothing', () => {
	it('results in plan/inputs.json leave check green, though the live text reads differently (rules out signing against live inputs)', slow, () => {
		const sb = fresh();
		const inputs = JSON.parse(sb.read('plan/inputs.json')) as Record<string, unknown>;
		sb.write(
			'plan/inputs.json',
			`${JSON.stringify({ ...inputs, mileSeconds: 372, run400Week8Seconds: 66, cleanAndJerk: 175, handstandPushUps: 6, ringDips: 10, lSitSeconds: 20, testReps: { squat: 6, press: 4, dl: 7 } }, null, '\t')}\n`
		);
		const changed = /^(\d+) units read differently/m.exec(sb.coach('inputs').stdout)?.[1];
		expect(Number(changed)).toBeGreaterThan(0);
		expect(sb.unsigned()).toStrictEqual([]);
		expect(sb.coach('check').status).toBe(0);
		expect(sb.coach('open', 'r1').status).not.toBe(0);
	});
});

describe('claim 6: rounds', () => {
	it('open refuses when nothing is unsigned (rules out empty rounds)', slow, () => {
		const sb = fresh();
		expect(sb.coach('open', 'r1').status).not.toBe(0);
		expect(existsSync(path.join(sb.dir, 'team/evo5/rounds/r1'))).toBe(false);
	});

	it('open refuses while another round is open (rules out two packets for the same text)', slow, () => {
		const sb = fresh();
		sb.edit(week3, 'relaxed pick-ups', 'loose pick-ups');
		expect(sb.coach('open', 'r1').status).toBe(0);
		sb.edit(week3, 'Target even rounds;', 'Keep the rounds even;');
		expect(sb.coach('open', 'r2').status).not.toBe(0);
		expect(existsSync(path.join(sb.dir, 'team/evo5/rounds/r2'))).toBe(false);
	});

	it('close refuses with unsigned units, --carry closes and the next round asks for them again (rules out losing carried units)', slow, () => {
		const sb = fresh();
		sb.edit(week3, 'relaxed pick-ups', 'loose pick-ups');
		expect(sb.coach('open', 'r1').status).toBe(0);
		expect(sb.coach('settle').status).toBe(0);
		expect(sb.coach('close').status).not.toBe(0);
		expect(sb.coach('open', 'r2').status).not.toBe(0);
		expect(sb.coach('close', '--carry').status).toBe(0);
		expect(sb.coach('open', 'r2').status).toBe(0);
		expect(sb.asked('r2')).toStrictEqual({ first: [tempo] });
	});

	it('close succeeds without --carry once everything in the round is signed, and signed coaches are not asked again', slow, () => {
		const sb = fresh();
		lengthenTempo(sb);
		expect(sb.coach('open', 'r1').status).toBe(0);
		signEverything(sb, 'r1');
		expect(sb.unsigned()).toStrictEqual([]);
		expect(sb.coach('close').status).toBe(0);
		expect(sb.coach('open', 'r2').status).not.toBe(0);
	});
});

const fileHashes = (root: string, dirs: string[]) =>
	Object.fromEntries(
		dirs.flatMap((dir) =>
			readdirSync(path.join(root, dir)).map((name) => [`${dir}/${name}`, createHash('sha256').update(readFileSync(path.join(root, dir, name))).digest('hex')])
		)
	);

describe('plan files stay byte-identical', () => {
	it('a whole round (status, show, lint, open, settle, close, defer, inputs, check) writes nothing in plan/ or the week sources (rules out the tool regenerating the plan)', slow, () => {
		const sb = fresh();
		lengthenTempo(sb);
		const before = fileHashes(sb.dir, ['plan', 'team/evo5/weeks']);
		// why: every command must actually run; a generator that throws writes nothing and would pass this test vacuously
		for (const args of [['status'], ['show', 'first'], ['lint'], ['open', 'r1']]) expect(sb.coach(...args).status, args.join(' ')).toBe(0);
		signEverything(sb, 'r1');
		for (const args of [['close'], ['inputs'], ['check']]) expect(sb.coach(...args).status, args.join(' ')).toBe(0);
		sb.edit(week3, 'relaxed pick-ups', 'loose pick-ups');
		const edited = fileHashes(sb.dir, ['plan', 'team/evo5/weeks']);
		sb.coach('defer', tempo, 'first', 'later');
		expect(fileHashes(sb.dir, ['plan', 'team/evo5/weeks'])).toStrictEqual(edited);
		expect(Object.keys(edited)).toStrictEqual(Object.keys(before));
	});
	// why: that committed plan/ is byte for byte what the generator makes is proven in scripts/plan-generate.spec.ts
});

describe('claim 8: no network', () => {
	it('every command runs with fetch, sockets, http(s) and DNS made to fail (rules out any network call)', slow, () => {
		const sb = fresh();
		const log = path.join(sb.dir, 'network.log');
		const guard = path.join(sb.dir, 'no-network.mjs');
		writeFileSync(
			guard,
			`import fs from 'node:fs'; import net from 'node:net'; import http from 'node:http'; import https from 'node:https'; import dns from 'node:dns'; import tls from 'node:tls';
const hit = (what) => { fs.appendFileSync(${JSON.stringify(log)}, what + '\\n'); throw new Error('network call: ' + what); };
globalThis.fetch = () => hit('fetch');
net.Socket.prototype.connect = () => hit('net.connect');
for (const [mod, name] of [[net, 'connect'], [net, 'createConnection'], [http, 'request'], [http, 'get'], [https, 'request'], [https, 'get'], [dns, 'lookup'], [dns, 'resolve'], [tls, 'connect']]) mod[name] = () => hit(name);
`
		);
		const env = { NODE_OPTIONS: `--import=${guard}` };
		lengthenTempo(sb);
		const runs = [['status'], ['show', 'hinshaw'], ['lint'], ['inputs'], ['open', 'r1']].map((args) => sb.coachEnv(env, ...args));
		for (const coach of Object.keys(sb.asked('r1')) as Parameters<Sandbox['packetCode']>[1][])
			sb.answer('r1', coach, { coach, packet: sb.packetCode('r1', coach), answers: [], signRest: true });
		runs.push(sb.coachEnv(env, 'settle'), sb.coachEnv(env, 'close'), sb.coachEnv(env, 'check'));
		expect(runs.map((r) => r.status)).toStrictEqual([0, 0, 0, 0, 0, 0, 0, 0]);
		expect(existsSync(log)).toBe(false);
	});

	it('no coach module imports a network module or calls fetch', () => {
		const files = ['scripts/coach.ts', ...readdirSync('scripts/coach').filter((n) => n.endsWith('.ts') && !n.includes('.spec.')).map((n) => `scripts/coach/${n}`)];
		for (const file of files) {
			const text = readFileSync(file, 'utf8');
			expect(text, file).not.toMatch(/from ['"](?:node:)?(?:https?|http2|net|tls|dns|dgram|undici)['"]/);
			expect(text, file).not.toMatch(/\bfetch\s*\(/);
		}
	});
});
