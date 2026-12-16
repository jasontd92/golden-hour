import { describe, expect, it } from 'vitest';
import { select, wilson, type ModelSummary } from './coach-report.ts';

describe('claim 5: wilson intervals', () => {
	it('wilson(0, 0) spans 0..1 (rules out a NaN or a 0..0 range when nothing ran)', () => {
		const r = wilson(0, 0);
		expect(r.low).toBe(0);
		expect(r.high).toBe(1);
	});

	it('wilson(9, 10) is a range around 0.9 with low above 0.55 (rules out a point estimate or a normal interval that ignores n)', () => {
		const r = wilson(9, 10);
		expect(r.low).toBeLessThan(0.9);
		expect(r.high).toBeGreaterThan(0.9);
		expect(r.low).toBeGreaterThan(0.55);
		expect(r.high).toBeLessThanOrEqual(1);
	});
});

const summary = (model: string, opts: { invariant: [number, number]; property: [number, number]; meanCost: number }): ModelSummary => ({
	model,
	job: 'rewrite-week',
	runs: opts.invariant[1],
	invariant: wilson(...opts.invariant),
	firstAttempt: wilson(opts.invariant[1], opts.invariant[1]),
	property: wilson(...opts.property),
	heldOutProperty: wilson(0, 0),
	contested: {},
	meanCost: opts.meanCost,
	meanSeconds: 10
});

describe('claim 5: select()', () => {
	it('never chooses a model with an invariant failure, even if cheapest and best (rules out ranking by property rate or cost alone)', () => {
		const flawed = summary('cheap-flawed', { invariant: [29, 30], property: [30, 30], meanCost: 0.01 });
		const clean = summary('clean', { invariant: [30, 30], property: [27, 30], meanCost: 0.5 });
		expect(select([flawed, clean], 'rewrite-week')?.model).toBe('clean');
	});

	it('returns no model when every candidate has an invariant failure', () => {
		const a = summary('a', { invariant: [29, 30], property: [30, 30], meanCost: 0.1 });
		const b = summary('b', { invariant: [0, 30], property: [30, 30], meanCost: 0.2 });
		expect(select([a, b], 'rewrite-week')).toBeUndefined();
	});

	it('among eligible models within noise of the best, chooses the cheapest (rules out always taking the top rate)', () => {
		// why: 25/30 and 26/30 sit well inside the noise of 27/30 at n = 30 (eval-principles §3: about ±8 points)
		const best = summary('best', { invariant: [30, 30], property: [27, 30], meanCost: 1 });
		const close = summary('close-cheap', { invariant: [30, 30], property: [25, 30], meanCost: 0.1 });
		const mid = summary('close-mid', { invariant: [30, 30], property: [26, 30], meanCost: 0.4 });
		expect(select([best, mid, close], 'rewrite-week')?.model).toBe('close-cheap');
	});

	it('a cheaper model clearly below the best is not chosen (rules out choosing the cheapest eligible regardless of rate)', () => {
		const best = summary('best', { invariant: [30, 30], property: [29, 30], meanCost: 1 });
		const weak = summary('weak-cheap', { invariant: [30, 30], property: [12, 30], meanCost: 0.05 });
		expect(select([weak, best], 'rewrite-week')?.model).toBe('best');
	});
});
