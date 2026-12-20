import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { DecisionRecord } from '#lib/domain/coach-updates.ts';
import { decisionLog, readDecisions } from './coach-tick.ts';

// why: when CI refuses the coach's commit none of it reaches main, so its decisions are logged as failed: the athlete sees that the week was not written, and the tick stops after two tries instead of paying for the same answer every day
export function refusedDecisions(live: readonly DecisionRecord[], candidate: readonly DecisionRecord[], reason: string): DecisionRecord[] {
	const known = new Set(live.map((record) => JSON.stringify(record)));
	return candidate
		.filter((record) => !known.has(JSON.stringify(record)))
		.map(({ change: _change, dose: _dose, ...record }) => (record.outcome === 'failed' ? record : { ...record, outcome: 'failed', error: reason }));
}

if (import.meta.main) {
	const { values } = parseArgs({ options: { candidate: { type: 'string' }, reason: { type: 'string' } } });
	if (!values.candidate || !values.reason) throw new Error('usage: node scripts/coach-publish.ts --candidate <sha> --reason "<why it was refused>"');
	const candidate = execFileSync('git', ['show', `${values.candidate}:${decisionLog}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
	const refused = refusedDecisions(readDecisions(), candidate.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line) as DecisionRecord), values.reason);
	for (const record of refused) appendFileSync(decisionLog, `${JSON.stringify(record)}\n`);
	console.log(`logged ${refused.length} refused ${refused.length === 1 ? 'decision' : 'decisions'}`);
}
