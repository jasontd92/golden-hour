import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadPlan } from './plan.ts';

const jsonFiles = (dir: string) =>
	Object.fromEntries(
		readdirSync(dir)
			.filter((f) => /^week-\d{2}\.json$/.test(f))
			.map((f) => [`/${dir}/${f}`, JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as unknown])
	);

type RawSession = { date: string; rpe?: number; blocks: { name: string; prescriptions: unknown[] }[] };
// why: plan/ is the signed block plan, which the coach never writes; the coach week is a frozen copy of the one served on 2026-12-16, so these prove the loader, not the coach's next week
const generated = jsonFiles('plan');
const frozenCoach = () => {
	const file = 'scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json';
	return { '/head-coach/weeks/week-02.json': JSON.parse(readFileSync(file, 'utf8')) as unknown };
};
const week2 = () => structuredClone(frozenCoach()['/head-coach/weeks/week-02.json']) as RawSession[];

describe('claim: the plan loader does not apply the head coach\'s rpe rule (only scripts/head-coach.ts validation does)', () => {
	it('a head-coach week 2 with every rpe removed still loads, and its Monday has no rpe (rules out the app refusing to open a week the coach left without rpe)', () => {
		const week = week2();
		for (const s of week) delete s.rpe;
		const plan = loadPlan(generated, { '/head-coach/weeks/week-02.json': week });
		expect(plan.find((s) => s.date === '2026-12-07')?.rpe).toBeUndefined();
	});

	it('a head-coach week 2 that says "RPE 9 for the day (test)." in text still loads (rules out sessionRpeProblems in the loader)', () => {
		const week = week2();
		week[0]!.blocks[0]!.prescriptions.push({ kind: 'freeText', text: 'RPE 9 for the day (test).' });
		expect(() => loadPlan(generated, { '/head-coach/weeks/week-02.json': week })).not.toThrow();
	});

	it('the served plan carries the frozen coach week\'s rpe (Mon 9) and generated weeks without one (rules out the loader dropping the field)', () => {
		const plan = loadPlan(generated, frozenCoach());
		expect(plan.find((s) => s.date === '2026-12-07')?.rpe).toBe(9);
		expect(plan.find((s) => s.date === '2026-12-01')?.rpe).toBeUndefined();
	});
});
