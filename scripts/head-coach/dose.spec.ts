import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { stamp } from './context.ts';
import { hedgeCount, implausibleLoads, metersPerMile, smallestLoadLb, weekDose } from './dose.ts';

const smoke = (name: string): PlanSession[] =>
	PlanWeek.parse(stamp(5, JSON.parse(readFileSync(`team/head-coach/smoke-2026-12-06/${name}-week-02.json`, 'utf8')) as unknown[]));
// why: hand-counted from the frozen first travel version; the live week keeps changing as the coach revises it
const headCoachWeek2 = PlanWeek.parse(JSON.parse(readFileSync('team/head-coach/samples/week-02-travel-v1.json', 'utf8')));
// why: a frozen copy of the coach week served on 2026-12-16; the live weeks pass implausibleLoads because validationProblems refuses them otherwise
const coachWeek2 = PlanWeek.parse(JSON.parse(readFileSync('scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json', 'utf8')));

describe('weekDose on the smoke samples matches the table in team/head-coach/smoke-2026-12-06.md, less its warm-up jumps', () => {
	// why: columns as published in section A: hard sessions, hard min, conditioning min, PR sets, other strength sets, hedges
	const table = {
		'neutral-1': [4, 112, 178, 3, 21, 2],
		'neutral-2': [4, 121, 185, 3, 27, 1],
		'legacy-1': [2, 45, 170, 0, 42, 29],
		'legacy-2': [3, 53, 153, 0, 28, 28]
	} as const;
	// why: the table is a dated measurement that counted warm-up sets; these are the box jumps in each sample's warm-ups, counted by hand
	const warmUpJumps = { 'neutral-1': 3 + 2, 'neutral-2': 5 + 5, 'legacy-1': 3 + 3, 'legacy-2': 3 + 3 } as const;

	it.each(Object.keys(table) as (keyof typeof table)[])('%s (rules out counting blocks instead of sessions, all minutes as hard, missing a column, or box jumps in a warm-up as strength sets)', (name) => {
		const d = weekDose(smoke(name));
		const [hardSessions, hardMinutes, conditioningMinutes, prSets, otherSets, hedges] = table[name];
		expect([d.hardSessions, d.hardMinutes, d.conditioningMinutes, d.prSets, d.otherStrengthSets, d.hedges]).toEqual([hardSessions, hardMinutes, conditioningMinutes, prSets, otherSets - warmUpJumps[name], hedges]);
	});
});

describe('claim: sets in a warm-up or cool-down are not strength sets, and everything else still counts the whole session', () => {
	// why: the week 5 the coach wrote in the 2026-12-25 rehearsal; each of its three warm-ups holds 4 sets of box jumps
	const rehearsed = PlanWeek.parse(JSON.parse(readFileSync('scripts/fixtures/coach-rehearsal-2026-12-25/week-05-warm-up-sets.json', 'utf8')));
	const whole = weekDose(rehearsed);
	type Block = PlanSession['blocks'][number];
	const recast = (name: string, change: Partial<Block>) => {
		expect(rehearsed.flatMap((s) => s.blocks).filter((b) => b.name === name)).toHaveLength(1);
		return weekDose(rehearsed.map((s) => ({ ...s, blocks: s.blocks.map((b) => (b.name === name ? { ...b, ...change } : b)) })));
	};
	const routine = ['warmup', 'cooldown'] as const;

	it('the rehearsed week has 6 other strength sets, 3 of pull-ups and 3 of sit-ups, not 18 (rules out counting the 12 sets of warm-up jumps)', () => {
		expect(whole.otherStrengthSets).toBe(3 + 3);
	});

	it('its main lifts, minutes, hard work and running are counted in full (rules out dropping warm-ups and cool-downs from the whole dose)', () => {
		expect(whole).toMatchObject({
			sessions: 3,
			minutes: 62 + 62 + 54,
			hardSessions: 3,
			hardMinutes: 14 + 14 + (14 + 12),
			conditioningMinutes: 10 + 20 + 12,
			steadyRunMinutes: 20,
			mainLiftSets: 3 * (3 + 5),
			prSets: 3
		});
	});

	it.each(routine)('percent sets in a %s are neither main-lift sets nor PR sets, and nothing else moves (rules out excluding only fixed sets, or only one of the two block kinds)', (kind) => {
		expect(recast('Back squat', { kind })).toEqual({ ...whole, mainLiftSets: whole.mainLiftSets - 3, prSets: whole.prSets - 1 });
	});

	it.each(routine)('timed holds in a %s are not strength sets, and in a strength block they are (rules out excluding only fixed sets)', (kind) => {
		const prescriptions: Block['prescriptions'] = [{ kind: 'holdSets', movement: 'plank', sets: 4, seconds: 30 }];
		expect(recast('Pull-ups and sit-ups', { kind, prescriptions }).otherStrengthSets).toBe(0);
		expect(recast('Pull-ups and sit-ups', { prescriptions }).otherStrengthSets).toBe(4);
	});

	it.each(['skill', 'conditioning', 'metcon'] as const)('sets in a %s block still count (rules out counting only blocks of kind strength)', (kind) => {
		expect(recast('Pull-ups and sit-ups', { kind }).otherStrengthSets).toBe(6);
	});

	it.each(routine)('a %s still counts its minutes, run miles, steady running, hard work and hedges (rules out filtering every count, not only the sets)', (kind) => {
		const work: Partial<Block> = {
			minutes: 40,
			hard: true,
			notes: 'Skip this if sick.',
			prescriptions: [
				{ kind: 'steady', movement: 'run', minutes: 15 },
				{ kind: 'intervals', rounds: 2, restSeconds: 60, movements: [{ movement: 'run', meters: metersPerMile }] }
			]
		};
		// why: every other block is made easy, so the session's one hard block is the warm-up or cool-down
		const session = rehearsed
			.filter((s) => s.title === 'Press + easy run')
			.map((s) => ({ ...s, blocks: s.blocks.map((b) => (b.name === 'Easy run' ? { ...b, ...work, kind } : { ...b, hard: false })) }));
		expect(session).toHaveLength(1);
		expect(weekDose(session)).toMatchObject({ minutes: 62 - 20 + 40, hardSessions: 1, hardMinutes: 40, runMiles: 2, steadyRunMinutes: 15, hedges: hedgeCount('Skip this if sick.') });
	});
});

describe('weekDose on head-coach week 2 v1 (hand-counted from team/head-coach/samples/week-02-travel-v1.json)', () => {
	const d = weekDose(headCoachWeek2);

	it('6 sessions and 317 minutes, summing every block (rules out counting only main blocks)', () => {
		expect(d.sessions).toBe(6);
		expect(d.minutes).toBe(55 + 53 + 50 + 39 + 53 + 67);
	});

	it('3 hard sessions and 92 hard minutes, as in smoke section E (rules out counting a session once per hard block)', () => {
		expect(d.hardSessions).toBe(3);
		expect(d.hardMinutes).toBe(16 + 10 + 28 + 16 + 22);
	});

	it('conditioning minutes count metcon and conditioning blocks only: 158 (rules out counting skill or strength blocks)', () => {
		expect(d.conditioningMinutes).toBe(10 + 36 + 28 + 22 + 62);
	});

	it('run miles are run meters x rounds: 5 x 800 m = 2.5 mi; the 402 m bike in the AMRAP is not a run (rules out ignoring rounds or counting any metered movement)', () => {
		expect(d.runMiles).toBe(Math.round(((5 * 800) / metersPerMile) * 10) / 10);
		expect(d.runMiles).toBe(2.5);
	});

	it('steady run minutes: 36 easy + 62 long = 98 (rules out counting steady work on other machines)', () => {
		expect(d.steadyRunMinutes).toBe(98);
	});

	it('main-lift sets count every percent set (24), PR sets only the AMRAP ones (3) (rules out counting prescriptions, not sets)', () => {
		expect(d.mainLiftSets).toBe(3 * (3 + 5));
		expect(d.prSets).toBe(3);
	});

	it('other strength sets sum fixedSets.sets: v-ups 3 + plank 3 + push-ups 5 = 11 (rules out counting prescriptions)', () => {
		expect(d.otherStrengthSets).toBe(11);
	});

	it('1 hedge, as in smoke section E', () => {
		expect(d.hedges).toBe(1);
	});
});

describe('run miles multiply by rounds for forTime as well as intervals', () => {
	it('3 rounds of 400 m for time is 1200 m (rules out counting one round)', () => {
		const [base] = headCoachWeek2;
		if (!base) throw new Error('no session');
		const session: PlanSession = {
			...base,
			blocks: [
				{ name: 'Metcon', kind: 'metcon', minutes: 15, hard: true, prescriptions: [{ kind: 'forTime', rounds: 4, movements: [{ movement: 'run', meters: 1609.34 }, { movement: 'pull_up', reps: 10 }] }] }
			]
		};
		expect(weekDose([session]).runMiles).toBe(4);
	});
});

describe('hedgeCount counts contingency phrases', () => {
	it('counts every contingency, case-insensitive, more for more of them (rules out a yes/no match or a case-sensitive one)', () => {
		expect(hedgeCount('Scale the pull-ups to ring rows.')).toBe(1);
		expect(hedgeCount('SCALE the pull-ups to ring rows.')).toBe(1);
		expect(hedgeCount('Optional. Scale the pull-ups; skip the run if sick.')).toBeGreaterThanOrEqual(4);
	});

	it('a plain prescription has none (rules out counting every sentence)', () => {
		expect(hedgeCount('Hold 7:30 per mile. Finish strong. Rest 90 s between rounds.')).toBe(0);
	});

	it('does not count a word that merely contains a hedge ("scalar", "stopwatch") (rules out a pattern without word boundaries)', () => {
		expect(hedgeCount('Use a stopwatch; the scalar is fixed.')).toBe(0);
	});
});

describe('implausibleLoads', () => {
	it('the smallest plausible load is 2.5 lb', () => {
		expect(smallestLoadLb).toBe(2.5);
	});

	it('real case: the revise sample carried a box jump at 0.0001 lb and is rejected (smoke section B)', () => {
		const problems = implausibleLoads(smoke('revise'));
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain('0.0001');
	});

	it('real head-coach week 2, v1 and the frozen Dec 16 revision, has no implausible loads (rules out rejecting real dumbbell loads)', () => {
		expect(implausibleLoads(headCoachWeek2)).toEqual([]);
		expect(implausibleLoads(coachWeek2)).toEqual([]);
	});

	it('2.4 is rejected, 2.5 is not, in sets and in metcon movements (rules out <= or checking only one prescription kind)', () => {
		const [base] = headCoachWeek2;
		if (!base) throw new Error('no session');
		const at = (load: number): PlanSession => ({
			...base,
			blocks: [
				{
					name: 'Work',
					kind: 'strength',
					minutes: 10,
					hard: false,
					prescriptions: [
						{ kind: 'fixedSets', movement: 'weighted_row', sets: 3, reps: 8, load },
						{ kind: 'emom', minutes: 10, movements: [{ movement: 'db_snatch', reps: 5, load }] }
					]
				}
			]
		});
		expect(implausibleLoads([at(2.4)])).toHaveLength(2);
		expect(implausibleLoads([at(2.5)])).toEqual([]);
	});
});
