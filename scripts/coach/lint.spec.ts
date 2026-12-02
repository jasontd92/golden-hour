import { describe, expect, it } from 'vitest';
import type { Block, PlanSession, PlanWeek } from '#lib/domain/plan.ts';
import { generatePlan } from '../plan-sessions.ts';
import { readInputs } from '../plan-generate.ts';
import { planProblems } from './lint.ts';

const real = () => structuredClone(generatePlan(readInputs()));
const session = (plan: PlanWeek[], id: string): PlanSession => plan.flat().find((s) => s.id === id) ?? expect.fail(`no session ${id}`);
const block = (s: PlanSession, name: string): Block => s.blocks.find((b) => b.name === name) ?? expect.fail(`no block ${name} in ${s.id}`);
const freeText = (b: Block, starts: string) => {
	const p = b.prescriptions.find((p) => p.kind === 'freeText' && p.text.startsWith(starts));
	if (p?.kind !== 'freeText') return expect.fail(`no freeText "${starts}" in ${b.name}`);
	return p;
};
const easyRun = (plan: PlanWeek[], id: string, name = 'Long run') => {
	const b = block(session(plan, id), name);
	const p = b.prescriptions.find((p) => p.kind === 'freeText' && /^\d+(?:\.\d+)? mi easy/.test(p.text));
	if (p?.kind !== 'freeText') return expect.fail(`no "N mi easy" line in ${id} ${name}`);
	return p;
};
const setMiles = (plan: PlanWeek[], id: string, miles: number) => {
	const p = easyRun(plan, id);
	p.text = p.text.replace(/^\d+(?:\.\d+)? mi easy/, `${miles} mi easy`);
};
const naming = (problems: string[], ...ids: string[]) => problems.filter((p) => ids.every((id) => p.includes(id)));

describe('claim 7: lint', () => {
	it('positive control: the committed plan has no problems', () => {
		expect(planProblems(real())).toStrictEqual([]);
	});

	describe('run sums', () => {
		const total = (plan: PlanWeek[]) => freeText(block(session(plan, 'evo5-w04-wed'), 'Mile test'), 'Total ');

		it('flags parts that do not add up to the stated miles (rules out no check)', () => {
			const plan = real();
			const line = total(plan);
			line.text = line.text.replace('(1200 + 800 + 1609 + 400 m)', '(1200 + 800 + 1609 + 1400 m)');
			expect(naming(planProblems(plan), 'evo5-w04-wed')).toHaveLength(1);
		});

		it('passes a changed line whose parts do add up (rules out flagging any edit)', () => {
			const plan = real();
			const line = total(plan);
			line.text = line.text.replace('Total 2.5 mi (1200 + 800 + 1609 + 400 m)', 'Total 3.1 mi (1200 + 800 + 1609 + 1400 m)');
			expect(planProblems(plan)).toStrictEqual([]);
		});
	});

	it('flags stated minutes that differ from the block minutes', () => {
		const plan = real();
		const line = freeText(block(session(plan, 'evo5-w04-wed'), 'Mile test'), 'Total ');
		line.text = line.text.replace('about 32 min', 'about 40 min');
		expect(naming(planProblems(plan), 'evo5-w04-wed')).toHaveLength(1);
	});

	describe('the hour cap', () => {
		it('flags a weekday session over 60 minutes', () => {
			const plan = real();
			const tue = session(plan, 'evo5-w03-tue');
			block(tue, 'Cool-down').minutes += 10;
			expect(naming(planProblems(plan), 'evo5-w03-tue')).toHaveLength(1);
		});

		it('lets Saturday run past an hour (real data: the week 3 long run is 66 min) (rules out capping every day)', () => {
			const plan = real();
			const sat = session(plan, 'evo5-w03-sat');
			expect(sat.blocks.reduce((sum, b) => sum + (b.optional ? 0 : b.minutes), 0)).toBeGreaterThan(60);
			expect(naming(planProblems(plan), 'evo5-w03-sat')).toStrictEqual([]);
		});
	});

	it('flags hard days back to back (Wed tempo, then a hard Thursday) (rules out counting only hard days per week)', () => {
		const plan = real();
		block(session(plan, 'evo5-w03-thu'), 'Easy run').hard = true;
		expect(naming(planProblems(plan), 'evo5-w03-wed', 'evo5-w03-thu')).toHaveLength(1);
	});

	it.each(['3 x 15 calf raises', '2 x 8 Bulgarian split squats', '3 x 10 step-ups', '2 x 12 leg extensions', '2 x 8 single-leg deadlifts'])(
		'flags leg isolation: "%s"',
		(text) => {
			const plan = real();
			block(session(plan, 'evo5-w03-tue'), 'Accessory').prescriptions.push({ kind: 'freeText', text });
			expect(naming(planProblems(plan), 'evo5-w03-tue')).toHaveLength(1);
		}
	);

	describe('long-run growth', () => {
		// why: shape.md, "longest_30d = longest single run (mi) in the prior 30 days (start 7, athlete-reported)"
		it('flags a long run more than 10% past the longest of the last 30 days (week 6: 7.5 mi after 6.5)', () => {
			const plan = real();
			setMiles(plan, 'evo5-w06-sat', 7.5);
			expect(naming(planProblems(plan), 'evo5-w06-sat')).toHaveLength(1);
		});

		it("counts the athlete's reported 7 mi in the first 30 days: 7.5 passes, 8 is flagged (rules out ignoring pre-plan history)", () => {
			const ok = real();
			setMiles(ok, 'evo5-w03-sat', 7.5);
			expect(naming(planProblems(ok), 'evo5-w03-sat')).toStrictEqual([]);
			const over = real();
			setMiles(over, 'evo5-w03-sat', 8);
			expect(naming(planProblems(over), 'evo5-w03-sat')).toHaveLength(1);
		});

		it('measures against the last 30 days, not the longest run ever (rules out an all-time maximum)', () => {
			const plan = real();
			// why: an 8 mi run in week 4, then 5 mi Saturdays; by week 10 that 8 mi is more than 30 days old
			setMiles(plan, 'evo5-w04-sat', 8);
			for (const week of [5, 6, 7, 8, 9]) setMiles(plan, `evo5-w0${week}-sat`, 5);
			setMiles(plan, 'evo5-w10-sat', 8);
			expect(naming(planProblems(plan), 'evo5-w10-sat')).toHaveLength(1);
		});

		it('allows growth of up to 10% (real data: week 6 is 7 mi after 6.5 in week 5)', () => {
			const plan = real();
			expect(easyRun(plan, 'evo5-w06-sat').text).toMatch(/^7 mi easy/);
			expect(easyRun(plan, 'evo5-w05-sat').text).toMatch(/^6\.5 mi easy/);
			expect(naming(planProblems(plan), 'evo5-w06-sat')).toStrictEqual([]);
		});
	});
});
