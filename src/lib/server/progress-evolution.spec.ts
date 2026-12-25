import { describe, expect, it } from 'vitest';
import type { PlanSession } from '#lib/domain/plan.ts';
import { defaultRange, evolutionContext, progressRanges } from '#lib/domain/progress-evolution.ts';
import { loadPlan } from './plan.ts';

// why: the signed block plan alone, whichever weeks the coach has rewritten since
const plan: PlanSession[] = loadPlan(undefined, {});
const firstMonday = '2026-11-30';

describe('evolutionContext', () => {
	it('Fran is tested in this plan, so it belongs to the evolution with no training max', () => {
		expect(evolutionContext(plan, { kind: 'benchmark', id: 'fran', targets: [] }, firstMonday)).toEqual({ firstMonday, trainingMaxes: [] });
	});

	it('back squat carries its training max by week', () => {
		const context = evolutionContext(plan, { kind: 'lift', id: 'back-squat', targets: [] }, firstMonday);
		expect(context?.trainingMaxes.length).toBeGreaterThan(0);
	});

	it('an item the plan never tests, with no targets, is not part of it', () => {
		expect(evolutionContext(plan, { kind: 'benchmark', id: 'king-kong', targets: [] }, firstMonday)).toBeUndefined();
	});

	it('offers Evolution first and by default only to items in the evolution', () => {
		const context = { firstMonday, trainingMaxes: [] };
		expect([progressRanges(context), defaultRange(context)]).toEqual([['Evolution', '30 days', '90 days', '1 year', 'All'], 'Evolution']);
		expect([progressRanges(undefined), defaultRange(undefined)]).toEqual([['30 days', '90 days', '1 year', 'All'], 'All']);
	});
});
