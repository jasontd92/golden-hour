import { parseArgs } from 'node:util';
import { scenarios } from './coach-scenarios.ts';
import { grade, readResults, type EvalResult } from './coach-eval.ts';

export interface Rate {
	passed: number;
	total: number;
	low: number;
	high: number;
}

// why: a pass rate from a handful of trials is a range, not a number; Wilson's interval stays honest near 0% and 100%
export function wilson(passed: number, total: number, z = 1.96): Rate {
	if (total === 0) return { passed, total, low: 0, high: 1 };
	const p = passed / total;
	const centre = p + (z * z) / (2 * total);
	const spread = z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total));
	const denominator = 1 + (z * z) / total;
	return { passed, total, low: Math.max(0, (centre - spread) / denominator), high: Math.min(1, (centre + spread) / denominator) };
}

export interface ModelSummary {
	model: string;
	job: EvalResult['job'];
	runs: number;
	infra?: number;
	invariant: Rate;
	firstAttempt: Rate;
	property: Rate;
	heldOutProperty: Rate;
	contested: Record<string, Rate>;
	meanCost: number;
	meanSeconds: number;
}

const count = (flags: boolean[]) => wilson(flags.filter(Boolean).length, flags.length);

// why: results are re-graded from their saved output, so a fixed or added check never needs a paid re-run
export function summarize(results: readonly EvalResult[]): ModelSummary[] {
	const byId = new Map(scenarios().map((s) => [s.id, s]));
	const regraded = results.map((r) => {
		const scenario = byId.get(r.scenario);
		return scenario && r.output ? { ...r, checks: grade(scenario, r.output) } : r;
	});
	const keys = [...new Set(regraded.map((r) => `${r.job}|${r.model}`))];
	return keys.map((key) => {
		const [job, model] = key.split('|') as [EvalResult['job'], string];
		const all = regraded.filter((r) => r.job === job && r.model === model);
		// why: a run that never completed an attempt (gateway timeout, provider down) says nothing about the model's output; it is counted apart
		const isInfra = (r: EvalResult) => !r.valid && r.attempts === 0;
		const runs = all.filter((r) => !isInfra(r));
		const invariantOk = (r: EvalResult) => r.valid && r.checks.every((c) => c.tier !== 'invariant' || c.pass);
		const properties = (held: boolean) => runs.filter((r) => r.heldOut === held && r.valid).flatMap((r) => r.checks.filter((c) => c.tier === 'property').map((c) => c.pass));
		const contestedIds = [...new Set(runs.flatMap((r) => r.checks.filter((c) => c.tier === 'contested').map((c) => c.id)))];
		return {
			model,
			job,
			runs: runs.length,
			infra: all.length - runs.length,
			invariant: count(runs.map(invariantOk)),
			firstAttempt: count(runs.map((r) => r.valid && r.attempts === 1)),
			property: count(properties(false)),
			heldOutProperty: count(properties(true)),
			contested: Object.fromEntries(contestedIds.map((id) => [id, count(runs.flatMap((r) => r.checks.filter((c) => c.id === id).map((c) => c.pass)))])),
			meanCost: runs.reduce((t, r) => t + r.costUsd, 0) / Math.max(1, runs.length),
			meanSeconds: runs.reduce((t, r) => t + r.seconds, 0) / Math.max(1, runs.length)
		};
	});
}

// why: the selection rule from the eval-principles skill: no invariant failure, property rate within noise of the best, held-out not clearly lower; cheapest wins
export function select(summaries: readonly ModelSummary[], job: EvalResult['job']): ModelSummary | undefined {
	const rate = (r: Rate) => r.passed / Math.max(1, r.total);
	// why: production runs unattended every day, so a model whose provider fails more than one call in five cannot be chosen however good its output
	const reliable = (s: ModelSummary) => (s.infra ?? 0) <= 0.2 * (s.runs + (s.infra ?? 0));
	const eligible = summaries.filter((s) => s.job === job && s.invariant.total > 0 && s.invariant.passed === s.invariant.total && reliable(s));
	const leader = eligible.toSorted((a, b) => b.property.passed / Math.max(1, b.property.total) - a.property.passed / Math.max(1, a.property.total))[0];
	// why: within noise means the candidate's measured rate reaches the leader's lower bound (27/30 ties 29/30); overlapping ranges alone admit any model on a few samples
	const withinNoise = eligible.filter((s) => leader && rate(s.property) >= leader.property.low && (s.heldOutProperty.total === 0 || rate(s.heldOutProperty) >= s.property.low));
	return withinNoise.toSorted((a, b) => a.meanCost - b.meanCost)[0];
}

const pct = (r: Rate) => (r.total === 0 ? '–' : `${r.passed}/${r.total} (${Math.round(r.low * 100)}–${Math.round(r.high * 100)}%)`);

export function table(summaries: readonly ModelSummary[]): string {
	const jobs = [...new Set(summaries.map((s) => s.job))];
	return jobs
		.map((job) => {
			const rows = summaries
				.filter((s) => s.job === job)
				.toSorted((a, b) => a.meanCost - b.meanCost)
				.map((s) => `| ${s.model} | ${s.runs}${s.infra ? ` (+${s.infra} infra)` : ''} | ${pct(s.invariant)} | ${pct(s.firstAttempt)} | ${pct(s.property)} | ${pct(s.heldOutProperty)} | ${Object.entries(s.contested).map(([id, r]) => `${id} ${r.passed}/${r.total}`).join(', ')} | $${s.meanCost.toFixed(3)} | ${Math.round(s.meanSeconds)} s |`);
			const chosen = select(summaries, job);
			return [`### ${job}`, '', '| Model | Runs | Invariants | First attempt | Properties (dev) | Properties (held-out) | Contested | Cost/run | Time |', '|---|---|---|---|---|---|---|---|---|', ...rows, '', `Selected: ${chosen ? `**${chosen.model}**` : 'none yet (no candidate passes every invariant)'}`].join('\n');
		})
		.join('\n\n');
}

if (import.meta.main) {
	const { values } = parseArgs({ options: { label: { type: 'string' } } });
	const results = readResults().filter((r) => !values.label || (r as EvalResult & { label?: string }).label === values.label);
	console.log(table(summarize(results)));
	console.log(`\nTotal spent: $${results.reduce((t, r) => t + r.costUsd, 0).toFixed(2)} over ${results.length} runs`);
}
