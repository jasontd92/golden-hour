import { describe, expect, it } from 'vitest';
import { planLastScores } from '#lib/server/last-scores.ts';
import { entries } from './+page.server.ts';

describe('a last score links to /progress/benchmarks/<id> only when that page exists', () => {
	it('every plan test with a last score is linked exactly when a benchmark page is prerendered for it, and Fran is (rules out linking every test, or none)', async () => {
		const pages = new Set((await entries()).map(({ id }) => id));
		const { history } = planLastScores();
		expect(history.fran?.linked).toBe(true);
		for (const [id, last] of Object.entries(history)) expect(last.linked, id).toBe(pages.has(id));
	});
});
