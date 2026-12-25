import { describe, expect, it, vi } from 'vitest';
import { planLastScores } from '#lib/server/last-scores.ts';
import { entries } from './+page.server.ts';

// why: the signed block plan tests Fran; a week the coach rewrites may not
vi.mock('#lib/server/plan.ts', async (original) => {
	const real = await original<typeof import('#lib/server/plan.ts')>();
	return { ...real, loadPlan: () => real.loadPlan(undefined, {}) };
});

describe('a last score links to /progress/benchmarks/<id> only when that page exists', () => {
	it('every plan test with a last score is linked exactly when a benchmark page is prerendered for it, and Fran is (rules out linking every test, or none)', async () => {
		const pages = new Set((await entries()).map(({ id }) => id));
		const { history } = planLastScores();
		expect(history.fran?.linked).toBe(true);
		for (const [id, last] of Object.entries(history)) expect(last.linked, id).toBe(pages.has(id));
	});
});
