import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadPlan } from './plan.ts';

describe('claim: every committed plan week still passes the wider rest and RPE text checks', () => {
	it('the app loads every plan/ and head-coach week, so restProblems throws on none (rules out the wider rest wording rejecting a committed coach week at load)', () => {
		const planWeeks = readdirSync('plan').filter((f) => /^week-\d+\.json$/.test(f)).length;
		const sessions = loadPlan();
		expect(new Set(sessions.map((s) => s.week)).size).toBe(planWeeks);
	});
});
