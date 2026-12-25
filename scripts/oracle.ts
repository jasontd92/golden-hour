import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { writeRecord } from './ledger.ts';

interface SessionResult {
	result?: string;
	total_cost_usd?: number;
	duration_ms?: number;
	usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
}

export const sessionTokens = ({ usage = {} }: SessionResult) =>
	(usage.input_tokens ?? 0) + (usage.output_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);

// why: undefined means the oracle never said, which is not the same as catching nothing
export function faultsIn(result: string): string[] | undefined {
	const lines = result.split('\n').map((line) => line.trim().replace(/^[-*]\s+/, '').replace(/^`(.*)`$/, '$1')).filter(Boolean);
	if (/^FAULTS:\s*none\b/.test(lines.at(-1) ?? '')) return [];
	const faults = lines.slice(lines.findLastIndex((line) => !/^FAULT:\s*\S/.test(line)) + 1).map((line) => line.replace(/^FAULT:\s*/, ''));
	return faults.length > 0 ? faults : undefined;
}

// why: the oracle runs as its own session with ROLE=oracle, and records its own cost so the ledger can weigh it against what it catches
if (import.meta.main) {
	const [brief, ...rest] = process.argv.slice(2);
	if (!brief) throw new Error('usage: pnpm oracle "<brief>" [--pr N]');
	const prIndex = rest.indexOf('--pr');
	const pr = prIndex >= 0 ? Number(rest[prIndex + 1]) : undefined;
	const args = ['-p', '--agent', 'oracle', '--permission-mode', 'acceptEdits', '--allowedTools', 'Bash(git *) Bash(pnpm *) Bash(node *) Bash(gh *)', '--output-format', 'json', brief];
	const { stdout, status } = spawnSync('claude', args, { env: { ...process.env, ROLE: 'oracle' }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
	const session = JSON.parse(stdout) as SessionResult;
	console.log(session.result ?? stdout);
	const faults = faultsIn(session.result ?? '');
	if (!faults) console.error('The oracle did not say what it caught, so the ledger will not show a catch. If it found a fault, add "caught" to the record.');
	const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
	const file = writeRecord(root, {
		at: new Date().toISOString(),
		by: 'oracle',
		result: status === 0 ? 'pass' : 'fail',
		tokens: sessionTokens(session),
		usd: Math.round((session.total_cost_usd ?? 0) * 100) / 100,
		minutes: Math.round((session.duration_ms ?? 0) / 600) / 100,
		...(pr ? { pr } : {}),
		...(faults ? { caught: faults.length } : {}),
		...(faults?.length ? { detail: faults.join('; ') } : {})
	});
	console.log(`recorded ${path.relative(root, file)}`);
	process.exitCode = status ?? 1;
}
