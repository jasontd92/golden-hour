import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { RunRecord } from './ledger.ts';
import { faultsIn, sessionTokens } from './oracle.ts';

describe('sessionTokens', () => {
	it('sums input, output, cache read and cache creation tokens; rules out counting only input + output, or skipping the cache', () => {
		expect(sessionTokens({ usage: { input_tokens: 41, output_tokens: 18_230, cache_read_input_tokens: 2_651_002, cache_creation_input_tokens: 37_771 } })).toBe(2_707_044);
	});

	it('treats a missing count, or missing usage, as 0, not NaN', () => {
		expect(sessionTokens({ usage: { output_tokens: 500, cache_read_input_tokens: 1000 } })).toBe(1500);
		expect(sessionTokens({})).toBe(0);
	});
});

describe('faultsIn', () => {
	const summary = 'Claims written: 3. Tests added: 5. Left for human judgment: the wording.';

	it('returns one entry per FAULT line, in order; rules out keeping only the first, or only a flag', () => {
		expect(faultsIn(`${summary}\n\nFAULT: scripts/a.ts: drops the last row\nFAULT: src/lib/b.ts: counts a rest day as missed\n`)).toEqual([
			'scripts/a.ts: drops the last row',
			'src/lib/b.ts: counts a rest day as missed'
		]);
	});

	it.each(['- FAULT: a.ts: wrong', '* FAULT: a.ts: wrong', '`FAULT: a.ts: wrong`', '- `FAULT: a.ts: wrong`'])('reads %j as the same fault; rules out missing a line written as Markdown', (line) => {
		expect(faultsIn(`${summary}\n\n${line}`)).toEqual(['a.ts: wrong']);
	});

	it('keeps a code span that ends a fault whole; rules out stripping its closing backtick as if the whole line were quoted', () => {
		expect(faultsIn(`${summary}\n\nFAULT: a.ts: an empty list returns \`undefined\``)).toEqual(['a.ts: an empty list returns `undefined`']);
	});

	it('reads "FAULTS: none" as an empty list, not undefined; rules out reporting a clean run as unknown', () => {
		expect(faultsIn(`${summary}\n\nFAULTS: none`)).toEqual([]);
	});

	it.each([
		['neither line', summary],
		['an empty message', ''],
		['a sentence with the marker inside it', `${summary}\nI would have added a FAULT: line, but no test proves it.`],
		['a sentence about faults', `${summary}\nFaults found earlier are fixed. No FAULTS: none line applies.`]
	])('is undefined for %s; rules out zero for unknown, and matching the marker anywhere in a line', (_, message) => {
		expect(faultsIn(message)).toBeUndefined();
	});

	it.each([
		['FAULTS: none', []],
		['FAULT: a.ts: wrong', ['a.ts: wrong']]
	])('trusts the ending %j over an example quoted earlier; rules out counting every FAULT line in the message', (ending, expected) => {
		const example = 'The parser is tested on lines such as:\n\n```\nFAULT: example.ts: an example\n```';
		expect(faultsIn(`${example}\n\n${summary}\n\n${ending}`)).toEqual(expected);
	});

	it('reads both formats that oracle.md tells the oracle to write; rules out the prompt and the parser drifting apart', () => {
		const formats = [...readFileSync('.claude/agents/oracle.md', 'utf8').matchAll(/`(FAULTS?: [^`]+)`/g)].map(([, format]) => format!);
		expect(formats.map((format) => faultsIn(`${summary}\n\n${format}`))).toEqual([['<file>: <what is wrong>'], []]);
	});
});

describe('oracle CLI (stand-in claude)', () => {
	const dir = mkdtempSync(path.join(tmpdir(), 'oracle-'));
	afterAll(() => rmSync(dir, { recursive: true, force: true }));
	const bin = path.join(dir, 'bin');
	mkdirSync(bin);
	const seen = path.join(dir, 'claude-seen.json');
	// why: a stand-in claude that records its argv and ROLE, then prints a --output-format json result, so the CLI runs without a real session
	writeFileSync(
		path.join(bin, 'claude'),
		`#!/usr/bin/env node
require('node:fs').writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ args: process.argv.slice(2), role: process.env.ROLE ?? null }));
process.stdout.write(JSON.stringify({ type: 'result', result: process.env.STUB_RESULT ?? 'tests written', total_cost_usd: 1.9512, duration_ms: 551400, usage: { input_tokens: 41, output_tokens: 18230, cache_read_input_tokens: 2651002, cache_creation_input_tokens: 37771 } }));
process.exitCode = Number(process.env.STUB_STATUS ?? 0);
`
	);
	chmodSync(path.join(bin, 'claude'), 0o755);
	let repos = 0;
	const oracle = (...args: string[]) => oracleSaying({}, ...args);
	const oracleSaying = (stub: { STUB_RESULT?: string; STUB_STATUS?: string }, ...args: string[]) => {
		const root = path.join(dir, `repo-${repos++}`);
		mkdirSync(root);
		execFileSync('git', ['init', '-q'], { cwd: root });
		const { ROLE: _role, ...env } = process.env;
		const result = spawnSync('node', [path.resolve('scripts/oracle.ts'), ...args], { cwd: root, encoding: 'utf8', env: { ...env, ...stub, PATH: `${bin}:${process.env.PATH}` } });
		const records = globSync(`${root}/verification/runs/*.json`).map((file) => ({ file, data: JSON.parse(readFileSync(file, 'utf8')) as RunRecord }));
		return { result, records, claude: JSON.parse(readFileSync(seen, 'utf8')) as { args: string[]; role: string | null } };
	};

	it('runs claude with ROLE=oracle even when the caller has no ROLE, and hands it the brief; rules out inheriting the implementer environment', () => {
		const { result, claude } = oracle('prove the ledger counts escapes', '--pr', '37');
		expect(result.status, result.stderr).toBe(0);
		expect(claude.role).toBe('oracle');
		expect(claude.args).toContain('prove the ledger counts escapes');
	});

	it('records one oracle run with summed tokens, usd, minutes and the --pr number; rules out recording nothing, or tokens without the cache', () => {
		const { records } = oracle('brief', '--pr', '37');
		expect(records).toHaveLength(1);
		const [{ file, data }] = records as [(typeof records)[0]];
		expect(data).toMatchObject({ by: 'oracle', result: 'pass', tokens: 2_707_044, pr: 37 });
		expect(data.usd).toBeCloseTo(1.95, 2);
		expect(data.minutes).toBeCloseTo(9.19, 2);
		expect(path.basename(file)).toBe(`${data.at.replace(/[:.]/g, '-')}-oracle.json`);
	});

	it('omits pr when --pr is not given', () => {
		const { records } = oracle('brief');
		expect(records).toHaveLength(1);
		expect(records[0]!.data).not.toHaveProperty('pr');
	});

	it('records caught as the number of FAULT lines and lists each in detail, beside the cost, without a warning; rules out parsing the faults but not recording them', () => {
		const { result, records } = oracleSaying({ STUB_RESULT: 'Done.\n\nFAULT: a.ts: drops the last row\nFAULT: b.ts: off by one' }, 'brief', '--pr', '37');
		expect(records).toHaveLength(1);
		const { data } = records[0]!;
		expect(data).toMatchObject({ by: 'oracle', result: 'pass', tokens: 2_707_044, usd: 1.95, minutes: 9.19, pr: 37, caught: 2 });
		expect(data.detail).toContain('a.ts: drops the last row');
		expect(data.detail).toContain('b.ts: off by one');
		expect(result.stderr).not.toContain('did not say');
	});

	it('records caught 0 for "FAULTS: none", without a warning; rules out a truthiness check that drops the zero', () => {
		const { result, records } = oracleSaying({ STUB_RESULT: 'Done.\n\nFAULTS: none' }, 'brief');
		expect(records[0]!.data.caught).toBe(0);
		expect(result.stderr).not.toContain('did not say');
	});

	it('records no caught, still records the cost, and warns on stderr when the session says neither; rules out writing 0 for unknown, or warning on stdout', () => {
		const { result, records } = oracleSaying({ STUB_RESULT: 'Tests written.' }, 'brief');
		expect(records).toHaveLength(1);
		expect(records[0]!.data).not.toHaveProperty('caught');
		expect(records[0]!.data).toMatchObject({ by: 'oracle', tokens: 2_707_044 });
		expect(result.stderr).toContain('did not say what it caught');
		expect(result.stdout).not.toContain('did not say what it caught');
	});

	it('records the faults of a session that exits non-zero, as a fail; rules out losing catches when the session fails', () => {
		const { result, records } = oracleSaying({ STUB_RESULT: 'FAULT: a.ts: wrong', STUB_STATUS: '1' }, 'brief');
		expect(result.status).toBe(1);
		expect(records[0]!.data).toMatchObject({ result: 'fail', caught: 1 });
	});
});
