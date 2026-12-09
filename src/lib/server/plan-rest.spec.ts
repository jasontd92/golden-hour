import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadPlan } from './plan.ts';

const jsonFiles = (dir: string) =>
	Object.fromEntries(
		readdirSync(dir)
			.filter((f) => /^week-\d{2}\.json$/.test(f))
			.map((f) => [`/${dir}/${f}`, JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as unknown])
	);

type RawBlock = { name: string; restSeconds?: number; alternate?: boolean; notes?: string; prescriptions: unknown[] };
type RawSession = { date: string; blocks: RawBlock[] };

const generated = jsonFiles('plan');
const headCoach = jsonFiles('head-coach/weeks');
const week2 = () => structuredClone(headCoach['/head-coach/weeks/week-02.json']) as RawSession[];
const trunkOf = (week: RawSession[]) => week.find((s) => s.date === '2026-12-08')!.blocks.find((b) => b.name === 'Trunk')!;

describe('claim: loadPlan refuses head-coach weeks with rest problems', () => {
	it('the committed plan and head-coach weeks load (positive control; rules out a check that rejects the real data)', () => {
		expect(() => loadPlan(generated, headCoach)).not.toThrow();
	});

	it('week 2 with Trunk\'s restSeconds removed throws, naming the day and block (rules out loadPlan skipping the rest check)', () => {
		const week = week2();
		delete trunkOf(week).restSeconds;
		expect(() => loadPlan(generated, { '/head-coach/weeks/week-02.json': week })).toThrow(/2026-12-08 Trunk/);
	});

	it('week 2 with "Alternate v-ups and plank, 45 s rest." put back in Trunk\'s text throws (rules out checking only the fields, not the text)', () => {
		const week = week2();
		trunkOf(week).notes = 'Alternate v-ups and plank, 45 s rest.';
		expect(() => loadPlan(generated, { '/head-coach/weeks/week-02.json': week })).toThrow(/Trunk/);
	});

	it('week 2 with "Rest two minutes between sets." in Trunk\'s notes throws, and with "Easy today; rest day tomorrow." loads (rules out loadPlan seeing only rest stated in digits, or refusing the bare word)', () => {
		const words = week2();
		trunkOf(words).notes = 'Rest two minutes between sets.';
		expect(() => loadPlan(generated, { '/head-coach/weeks/week-02.json': words })).toThrow(/2026-12-08 Trunk/);
		const restDay = week2();
		trunkOf(restDay).notes = 'Easy today; rest day tomorrow.';
		expect(() => loadPlan(generated, { '/head-coach/weeks/week-02.json': restDay })).not.toThrow();
	});

	it('generated plan/ weeks still state rest in text and load without a head-coach week (rules out applying the head-coach rule to the legacy plan)', () => {
		const accessory = (generated['/plan/week-01.json'] as RawSession[]).find((s) => s.date === '2026-12-01')!.blocks.find((b) => b.name === 'Accessory')!;
		expect(JSON.stringify(accessory.prescriptions)).toContain('rest 60-75 s after each pair');
		expect(() => loadPlan(generated, {})).not.toThrow();
	});
});
