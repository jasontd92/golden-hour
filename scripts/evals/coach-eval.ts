import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import type { PlanSession } from '#lib/domain/plan.ts';
import { coach, mergeRevision, publishProblems, readDocs } from '../head-coach.ts';
import { loadEnv } from '../locations-pull.ts';
import { checkWeek, type CheckResult } from './coach-checks.ts';
import { scenarios, type Scenario } from './coach-scenarios.ts';

export const resultsFile = 'evals/coach/results.jsonl';

export interface EvalResult {
	at: string;
	model: string;
	scenario: string;
	job: Scenario['expect']['job'];
	heldOut: boolean;
	sample: number;
	valid: boolean;
	costUsd: number;
	seconds: number;
	attempts: number;
	error?: string;
	output?: PlanSession[];
	checks: CheckResult[];
}

export const readResults = (file = resultsFile): EvalResult[] =>
	existsSync(file)
		? readFileSync(file, 'utf8')
				.split('\n')
				.filter((l) => l.trim())
				.map((l) => JSON.parse(l) as EvalResult)
		: [];

// why: graded as production applies it, a revision keeps only days from the decision's date on
export function grade(scenario: Scenario, output: PlanSession[]): CheckResult[] {
	const from = scenario.expect.from;
	const returned = scenario.expect.job === 'rewrite-days' && from ? output.filter((s) => s.date >= from) : output;
	const merged = scenario.expect.job === 'rewrite-days' ? mergeRevision(scenario.original, returned, from) : returned;
	const refused = publishProblems(scenario.request, output);
	return [
		...checkWeek(scenario.expect, returned, merged, scenario.original),
		// why: a week the app refuses is worth nothing however good its training is, and 152 revisions were once graded without anyone loading one
		{ id: 'app-serves-it', tier: 'invariant', source: 'servePlan, as the app builds', pass: refused.length === 0, ...(refused.length > 0 ? { detail: refused.join('; ').slice(0, 300) } : {}) }
	];
}

async function runOne(scenario: Scenario, model: string, sample: number): Promise<EvalResult> {
	const base = { at: new Date().toISOString(), model, scenario: scenario.id, job: scenario.expect.job, heldOut: scenario.heldOut, sample };
	try {
		const run = await coach(scenario.request, readDocs('.'), scenario.calendar, model);
		return { ...base, valid: true, costUsd: run.costUsd, seconds: run.seconds, attempts: run.attempts, output: run.sessions, checks: grade(scenario, run.sessions) };
	} catch (error) {
		const spent = error as { costUsd?: number; seconds?: number; attempts?: number; message?: string };
		return { ...base, valid: false, costUsd: spent.costUsd ?? 0, seconds: spent.seconds ?? 0, attempts: spent.attempts ?? 0, error: String(spent.message ?? error).slice(0, 300), checks: [] };
	}
}

async function pool<T>(jobs: (() => Promise<T>)[], size: number): Promise<void> {
	let next = 0;
	await Promise.all(
		Array.from({ length: size }, async () => {
			while (next < jobs.length) await jobs[next++]?.();
		})
	);
}

if (import.meta.main) {
	const { values } = parseArgs({
		options: {
			models: { type: 'string' },
			scenarios: { type: 'string', default: 'dev' },
			samples: { type: 'string', default: '1' },
			concurrency: { type: 'string', default: '6' },
			budget: { type: 'string', default: '5' },
			label: { type: 'string', default: '' }
		}
	});
	loadEnv();
	const models = (values.models ?? '').split(',').filter(Boolean);
	if (models.length === 0) throw new Error('usage: node scripts/evals/coach-eval.ts --models a,b [--scenarios dev|held|all|id,id] [--samples N] [--budget USD]');
	const all = scenarios();
	const chosen = values.scenarios === 'all' ? all : values.scenarios === 'dev' ? all.filter((s) => !s.heldOut) : values.scenarios === 'held' ? all.filter((s) => s.heldOut) : all.filter((s) => values.scenarios.split(',').includes(s.id));
	const budget = Number(values.budget);
	let spent = 0;
	mkdirSync(path.dirname(resultsFile), { recursive: true });
	const jobs = models.flatMap((model) =>
		chosen.flatMap((scenario) =>
			Array.from({ length: Number(values.samples) }, (_, i) => async () => {
				// why: a hard stop on spend; jobs already running finish, new ones never start past the budget
				if (spent >= budget) return;
				const result = await runOne(scenario, model, i + 1);
				spent += result.costUsd;
				appendFileSync(resultsFile, `${JSON.stringify({ ...result, ...(values.label ? { label: values.label } : {}) })}\n`);
				const failed = result.checks.filter((c) => !c.pass && c.tier !== 'contested').map((c) => c.id);
				console.log(`${model} ${scenario.id}#${i + 1} ${result.valid ? 'valid' : 'INVALID'} $${result.costUsd.toFixed(3)} ${Math.round(result.seconds)}s a${result.attempts}${scenario.heldOut ? '' : failed.length ? ` fails: ${failed.join(',')}` : ''}${result.error ? ` (${result.error.slice(0, 120)})` : ''} | spent $${spent.toFixed(2)}`);
			})
		)
	);
	await pool(jobs, Number(values.concurrency));
	console.log(`done: $${spent.toFixed(2)} of $${budget}`);
	// why: the leaderboard is the one place the athlete reads every round, so each run refreshes it
	spawnSync('node', ['scripts/evals/coach-leaderboard.ts'], { stdio: 'inherit' });
}
