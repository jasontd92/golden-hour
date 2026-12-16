import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadPlan } from './plan.ts';

const jsonFiles = (dir: string) =>
	Object.fromEntries(
		readdirSync(dir)
			.filter((f) => /^week-\d{2}\.json$/.test(f))
			.map((f) => [`/${dir}/${f}`, JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as unknown])
	);

// why: plan/ is the signed block plan, which the coach never writes; the injected coach week is a frozen copy of the one served on 2026-12-16, so a new coach week cannot fail these
const generated = jsonFiles('plan');
const headCoach = jsonFiles('head-coach/weeks');
const headCoachWeek2 = jsonFiles('scripts/fixtures/served-2026-12-16/head-coach/weeks')['/scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json'] as {
	date: string;
	title: string;
	location: string;
}[];

describe('loadPlan', () => {
	// why: injected with no head-coach weeks so this stays about the generated plan, whichever weeks the head coach has replaced
	it('reads all 13 generated plan weeks, in date order', () => {
		const plan = loadPlan(generated, {});
		expect(plan[0]).toMatchObject({ id: 'evo5-w01-tue', date: '2026-12-01', week: 1, title: 'Press + Pull-ups' });
		expect(plan.at(-1)).toMatchObject({ id: 'evo5-w13-sat', date: '2027-02-27', week: 13, title: '400 test + Grace' });
		expect(plan.map((s) => s.date)).toEqual(plan.map((s) => s.date).toSorted());
	});

	it('fails the build on a file that is not a PlanWeek', () => {
		expect(() => loadPlan({ '/plan/week-bad.json': [{ date: 'Monday' }] }, {})).toThrow('/plan/week-bad.json');
	});
});

describe('loadPlan serves head-coach weeks in place of generated ones', () => {
	it('a head-coach week replaces the generated week with the same number, session for session (rules out serving both, or the generated one)', () => {
		const plan = loadPlan(generated, { '/head-coach/weeks/week-02.json': headCoachWeek2 });
		const week2 = plan.filter((s) => s.week === 2);
		expect(week2.map((s) => [s.date, s.title, s.location])).toEqual(headCoachWeek2.map((s) => [s.date, s.title, s.location]));
		expect(new Set(plan.map((s) => s.date)).size).toBe(plan.length);
	});

	it('every other generated week is served unchanged (rules out dropping or rewriting weeks the head coach did not write)', () => {
		const plan = loadPlan(generated, { '/head-coach/weeks/week-02.json': headCoachWeek2 });
		const untouched = loadPlan(generated, {});
		expect(plan.filter((s) => s.week !== 2)).toEqual(untouched.filter((s) => s.week !== 2));
		expect(new Set(plan.map((s) => s.week)).size).toBe(13);
	});

	it('the result stays in date order with a head-coach week in the middle (rules out appending head-coach weeks at the end)', () => {
		const plan = loadPlan(generated, { '/head-coach/weeks/week-02.json': headCoachWeek2 });
		expect(plan.map((s) => s.date)).toEqual(plan.map((s) => s.date).toSorted());
	});

	it('the week number decides, not the file name (rules out matching on the path)', () => {
		const plan = loadPlan(generated, { '/head-coach/weeks/anything.json': headCoachWeek2 });
		expect(plan.filter((s) => s.week === 2).map((s) => s.title)).toEqual(headCoachWeek2.map((s) => s.title));
	});

	it('a head-coach file that is not a valid PlanWeek fails the build naming its path (rules out silently falling back to the generated week)', () => {
		const broken = headCoachWeek2.map((s) => ({ ...s, location: 'beach' }));
		expect(() => loadPlan(generated, { '/head-coach/weeks/week-02.json': broken })).toThrow('/head-coach/weeks/week-02.json');
		expect(() => loadPlan(generated, { '/head-coach/weeks/week-05.json': [] })).toThrow('/head-coach/weeks/week-05.json');
	});

	// why: reads the live directories on purpose: it proves the default wiring, and asserts nothing about what the coach wrote beyond that a file exists
	it('by default, every file in head-coach/weeks is served in place of its generated week (rules out the app not reading head-coach/weeks)', () => {
		const plan = loadPlan();
		const replaced = Object.values(headCoach) as { week: number; title: string }[][];
		expect(replaced.length).toBeGreaterThan(0);
		for (const week of replaced) {
			const n = week[0]?.week;
			expect(plan.filter((s) => s.week === n).map((s) => s.title), `week ${n}`).toEqual(week.map((s) => s.title));
		}
		const kept = loadPlan(generated, {}).filter((s) => !replaced.some((w) => w[0]?.week === s.week));
		expect(plan.filter((s) => !replaced.some((w) => w[0]?.week === s.week))).toEqual(kept);
	});
});
