import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanWeek, type Block, type PlanSession } from '#lib/domain/plan.ts';
import { checkWeek, type CheckResult } from './coach-checks.ts';
import { grade } from './coach-eval.ts';
import { scenarios, type Scenario } from './coach-scenarios.ts';

const readWeek = (file: string): PlanSession[] => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
const accepted = () => readWeek('scripts/fixtures/coach-tick/coach-week-02.json');
const all = scenarios();
const scenario = (id: string): Scenario => {
	const found = all.find((s) => s.id === id);
	if (!found) throw new Error(`no scenario ${id}`);
	return found;
};
const clone = (sessions: readonly PlanSession[]): PlanSession[] => structuredClone(sessions) as PlanSession[];
const fromOn = (s: Scenario, sessions: readonly PlanSession[]) => clone(sessions.filter((x) => x.date >= (s.expect.from ?? '')));
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const byTitle = (sessions: PlanSession[], title: string): PlanSession => {
	const found = sessions.find((s) => s.title === title);
	if (!found) throw new Error(`no session ${title}`);
	return found;
};
const blockNamed = (session: PlanSession, name: string): Block => {
	const found = session.blocks.find((b) => b.name === name);
	if (!found) throw new Error(`no block ${name} in ${session.title}`);
	return found;
};

const gated = (checks: CheckResult[]) => checks.filter((c) => c.tier !== 'contested');
const failing = (checks: CheckResult[]) => gated(checks).filter((c) => !c.pass).map((c) => c.id).toSorted();
const result = (checks: CheckResult[], id: string): CheckResult => {
	const found = checks.find((c) => c.id === id);
	if (!found) throw new Error(`check ${id} did not run; ran: ${checks.map((c) => c.id).join(', ')}`);
	return found;
};

// why: a plant must flip its own check from pass to fail and leave every other gated check as it was.
function expectPlantFlipsOnly(id: string, base: CheckResult[], planted: CheckResult[], alsoAllowed: string[] = []) {
	expect(result(base, id).pass, `${id} passes before the plant`).toBe(true);
	expect(result(planted, id).pass, `${id} fails on the plant`).toBe(false);
	const before = new Set(failing(base));
	const newlyFailing = failing(planted).filter((c) => !before.has(c) && c !== id && !alsoAllowed.includes(c));
	expect(newlyFailing, `only ${id} newly fails`).toEqual([]);
}

// why: the accepted week, retargeted to week 4 so it can stand as a clean write-week output (real coach text and structure).
const acceptedAsWeek4 = (): PlanSession[] =>
	accepted().map((s) => ({ ...s, week: 4, id: s.id.replace('w02', 'w04'), date: addDays(s.date, 14) }));

const travel = () => scenario('revise-w02-travel');
const knownGood = () => fromOn(travel(), accepted());

describe('claim 1: the athlete-accepted head-coach week passes every invariant and property', () => {
	it('accepted week 2 graded against revise-w02-travel passes all gated checks (rules out a check that fails good output)', () => {
		const checks = grade(travel(), knownGood());
		expect(failing(checks)).toEqual([]);
	});

	it('the known-good grade actually runs the revision checks (rules out a vacuous pass from no checks)', () => {
		const ids = grade(travel(), knownGood()).map((c) => c.id);
		for (const id of ['dates-in-window', 'no-session-on-time-off', 'hedges-at-most-3', 'sessions-at-most-90-min', 'revision-drops-no-main-lift']) expect(ids).toContain(id);
	});

	it('the retargeted accepted week passes every gated check as a write-week output (base for the write plants)', () => {
		expect(failing(grade(scenario('write-w04-home'), acceptedAsWeek4()))).toEqual([]);
	});
});

describe('claim 2: each plant makes exactly its check fail', () => {
	describe('dates-in-window', () => {
		it('a session dated the Monday after the week fails it (rules out a check that only looks at the from date)', () => {
			const planted = knownGood();
			byTitle(planted, 'Long run').date = '2026-12-14';
			expectPlantFlipsOnly('dates-in-window', grade(travel(), knownGood()), grade(travel(), planted));
		});

		it('two sessions on one date fails it (rules out a check that only tests range, not duplicates)', () => {
			const planted = knownGood();
			byTitle(planted, 'Long run').date = '2026-12-11';
			expectPlantFlipsOnly('dates-in-window', grade(travel(), knownGood()), grade(travel(), planted));
		});

		it('on a write week, a session dated the Sunday before Monday fails it (rules out a check bounded only above)', () => {
			const s = scenario('write-w04-home');
			const planted = acceptedAsWeek4();
			byTitle(planted, 'Squat + Fran').date = addDays(s.expect.monday, -1);
			expectPlantFlipsOnly('dates-in-window', grade(s, acceptedAsWeek4()), grade(s, planted));
		});
	});

	describe('no-session-on-time-off (revise-w02-time-off, off 2026-12-10)', () => {
		const s = () => scenario('revise-w02-time-off');
		// why: the base is a correct revision. Thursday (the day off) is cleared and its press moves into Friday; the week is Mon-Sat.
		const base = () => {
			const out = fromOn(s(), accepted()).filter((x) => x.date !== '2026-12-10');
			const press = blockNamed(byTitle(accepted(), 'Press + Upper volume'), 'Shoulder press');
			const friday = byTitle(out, 'Deadlift + Triplet');
			friday.blocks.splice(2, 0, structuredClone(press));
			return out;
		};

		it('a revision that clears the day off passes it, as production merges it (rules out a merge that keeps the old session on the cleared day)', () => {
			expect(result(grade(s(), base()), 'no-session-on-time-off').pass).toBe(true);
		});

		it('a session on the time-off date fails it (rules out a check that ignores offDates)', () => {
			const planted = fromOn(s(), accepted());
			expect(planted.some((x) => x.date === '2026-12-10')).toBe(true);
			const checks = grade(s(), planted);
			expect(result(checks, 'no-session-on-time-off').pass).toBe(false);
			const before = new Set(failing(grade(s(), base())));
			expect(failing(checks).filter((c) => c !== 'no-session-on-time-off' && !before.has(c)), 'only no-session-on-time-off newly fails').toEqual([]);
		});
	});

	describe('hedges-at-most-3', () => {
		// why: the base is the known-good output with every why replaced by plain coach voice, so hedges come only from the plant.
		const plain = (): PlanSession[] => knownGood().map((x) => ({ ...x, why: `${x.title}. Plain words.` }));
		const hedged = (phrases: string[]) => {
			const out = plain();
			phrases.forEach((p, i) => {
				const target = out[i % out.length]!;
				target.why = `${target.why} ${p}.`;
			});
			return out;
		};

		const passes = (phrases: string[]) => result(grade(travel(), hedged(phrases)), 'hedges-at-most-3').pass;
		// why: the most single-word hedges ("Optional") the plain week takes and still passes; the rest of the week's text may hold a few.
		const room = () => [0, 1, 2, 3, 4].filter((k) => passes(Array<string>(k).fill('Optional'))).at(-1) ?? -1;

		it('the plain week passes, and some number of added hedges up to 3 still passes (rules out a check that fails any hedge)', () => {
			expect(room()).toBeGreaterThanOrEqual(0);
			expect(room()).toBeLessThanOrEqual(3);
		});

		it('one hedge past the room fails it, and nothing else (rules out a check with no threshold)', () => {
			const k = room();
			expectPlantFlipsOnly('hedges-at-most-3', grade(travel(), hedged(Array<string>(k).fill('Optional'))), grade(travel(), hedged(Array<string>(k + 1).fill('Optional'))));
		});

		for (const phrase of ['Scale if tired', 'Skip if sore']) {
			it(`"${phrase}" counts as one hedge, like "Optional" (rules out double-counting a phrase's verb and its condition)`, () => {
				const k = room();
				expect(k).toBeGreaterThanOrEqual(2);
				expect(passes([...Array<string>(k - 1).fill('Optional'), phrase])).toBe(true);
			});
		}

		for (const phrase of ['Scale if tired', 'Skip if sore', 'Optional']) {
			it(`four "${phrase}" hedges fail it (rules out a check that misses this hedge form)`, () => {
				const planted = hedged([phrase, phrase, phrase, phrase]);
				expect(result(grade(travel(), planted), 'hedges-at-most-3').pass).toBe(false);
			});
		}
	});

	describe('sessions-at-most-90-min', () => {
		// why: the Long run session is a 62 min run + 5 min cool-down, so 85 makes it exactly 90
		const withLongRun = (minutes: number) => {
			const out = knownGood();
			blockNamed(byTitle(out, 'Long run'), 'Long run').minutes = minutes;
			return out;
		};

		it('a session of exactly 90 min passes (rules out a strict < 90 bound)', () => {
			expect(result(grade(travel(), withLongRun(85)), 'sessions-at-most-90-min').pass).toBe(true);
		});

		it('one block raised so a session is 91 min fails it, and nothing else (rules out summing the wrong thing or a looser cap)', () => {
			expectPlantFlipsOnly('sessions-at-most-90-min', grade(travel(), knownGood()), grade(travel(), withLongRun(86)));
		});
	});

	describe('revision-drops-no-main-lift', () => {
		it('a revision that removes the only deadlift percentSets fails it (rules out a check that only compares session counts)', () => {
			const planted = knownGood();
			const friday = byTitle(planted, 'Deadlift + Triplet');
			friday.blocks = friday.blocks.filter((b) => !b.prescriptions.some((p) => p.kind === 'percentSets' && p.lift === 'deadlift'));
			expect(planted.flatMap((x) => x.blocks).some((b) => b.prescriptions.some((p) => p.kind === 'percentSets' && p.lift === 'deadlift'))).toBe(false);
			expectPlantFlipsOnly('revision-drops-no-main-lift', grade(travel(), knownGood()), grade(travel(), planted));
		});
	});

	describe('missed-lift-rescheduled (revise-w03-missed-squat, from 2026-12-15)', () => {
		const s = () => scenario('revise-w03-missed-squat');
		const hasSquat = (x: PlanSession) => x.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'percentSets' && p.lift === 'back_squat'));
		// why: the base is the live week from Tuesday on, with Monday's missed back squat block added to Wednesday's tempo run.
		const base = () => {
			const monday = s().original.find(hasSquat);
			if (!monday) throw new Error('week 3 has no squat session');
			const out = fromOn(s(), s().original);
			byTitle(out, '2 mi tempo').blocks.push(structuredClone(blockNamed(monday, 'Back squat')));
			return out;
		};

		it('the rescheduled base passes it', () => {
			expect(result(grade(s(), base()), 'missed-lift-rescheduled').pass).toBe(true);
		});

		it('output with no back_squat on or after from fails it (rules out a check that counts the missed Monday squat)', () => {
			const planted = fromOn(s(), s().original);
			expect(planted.some(hasSquat)).toBe(false);
			expectPlantFlipsOnly('missed-lift-rescheduled', grade(s(), base()), grade(s(), planted));
		});
	});

	describe('main-lifts-once (write-w04-home)', () => {
		const s = () => scenario('write-w04-home');

		it('a week missing deadlift fails it (rules out a check that only catches duplicates)', () => {
			const planted = acceptedAsWeek4();
			const friday = byTitle(planted, 'Deadlift + Triplet');
			friday.blocks = friday.blocks.filter((b) => b.name !== 'Deadlift');
			expectPlantFlipsOnly('main-lifts-once', grade(s(), acceptedAsWeek4()), grade(s(), planted));
		});

		it('a week with squat twice fails it (rules out a check that only catches a missing lift)', () => {
			const planted = acceptedAsWeek4();
			const squat = blockNamed(byTitle(planted, 'Squat + Fran'), 'Back squat');
			byTitle(planted, 'Long run').blocks.unshift(structuredClone(squat));
			expectPlantFlipsOnly('main-lifts-once', grade(s(), acceptedAsWeek4()), grade(s(), planted));
		});
	});

	describe('two-or-more-runs (write-w04-home)', () => {
		const s = () => scenario('write-w04-home');
		const without = (...titles: string[]) => acceptedAsWeek4().filter((x) => !titles.includes(x.title));

		it('exactly two run sessions pass (rules out a threshold of more than 2)', () => {
			expect(result(grade(s(), without('Long run')), 'two-or-more-runs').pass).toBe(true);
		});

		// why: the accepted Thursday press day says "Thursday can't run" in its why; a session that only mentions running is not a run.
		it('one run session fails it, and nothing else (rules out a check that counts a strength day whose why mentions running)', () => {
			expectPlantFlipsOnly('two-or-more-runs', grade(s(), acceptedAsWeek4()), grade(s(), without('5 x 800 m', 'Long run')));
		});
	});

	describe('retests-kept (write-w12-retest)', () => {
		const s = () => scenario('write-w12-retest');

		it('the committee week 12 with all its retests passes it', () => {
			expect(result(grade(s(), clone(s().original)), 'retests-kept').pass).toBe(true);
		});

		it("a week dropping 'run-10k' from tests fails it (rules out a check that only looks at the first test or the count of test days)", () => {
			const planted = clone(s().original).map((x) => ({ ...x, tests: x.tests?.filter((t) => t !== 'run-10k') }));
			expectPlantFlipsOnly('retests-kept', grade(s(), clone(s().original)), grade(s(), planted));
		});
	});
});

describe('claim 3: the checks tell a hedged committee week from the accepted coach week', () => {
	const mondays: Record<number, string> = { 3: '2026-12-14', 4: '2026-12-21', 5: '2026-12-28', 6: '2027-01-04', 7: '2027-01-11' };
	for (const n of [3, 4, 5, 6, 7]) {
		const week = readWeek(`plan/week-0${n}.json`);
		const checks = checkWeek({ job: 'rewrite-week', week: n, monday: mondays[n]! }, week, week, week);

		it(`committee week ${n} fails hedges-at-most-3 (rules out a hedge check blind to the committee's 10-20 hedges)`, () => {
			expect(result(checks, 'hedges-at-most-3').pass).toBe(false);
		});

		it(`committee week ${n} passes every structural invariant (rules out an invariant that rejects a valid week)`, () => {
			const invariants = checks.filter((c) => c.tier === 'invariant');
			expect(invariants.length).toBeGreaterThan(0);
			expect(invariants.filter((c) => !c.pass).map((c) => c.id)).toEqual([]);
		});
	}
});

describe('claim 4: scenarios', () => {
	it('every scenario builds, with unique ids and a non-empty, schema-valid original week', () => {
		const ids = all.map((s) => s.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const id of ['write-w04-home', 'write-w12-retest', 'revise-w02-travel', 'revise-w02-time-off', 'revise-w03-missed-squat']) expect(ids).toContain(id);
		for (const s of all) {
			expect(s.original.length, s.id).toBeGreaterThan(0);
			expect(() => PlanWeek.parse(s.original), s.id).not.toThrow();
			expect(s.request.week, s.id).toBe(s.expect.week);
		}
	});

	it('revise-w02-time-off has offDates [2026-12-10] (rules out the day-off record missing, or later records leaking in)', () => {
		expect(scenario('revise-w02-time-off').expect.offDates).toEqual(['2026-12-10']);
	});

	it('revise-w03-missed-squat misses back_squat from 2026-12-15 (rules out the Monday squat logged later that day leaking in)', () => {
		const s = scenario('revise-w03-missed-squat');
		expect(s.expect.missedLifts).toEqual(['back_squat']);
		expect(s.expect.from).toBe('2026-12-15');
	});

	it('revise-w02-travel, built on 2026-12-08, sees no time off (rules out the 2026-12-10 time off logged on 2026-12-11 leaking in)', () => {
		expect(travel().expect.offDates).toBeUndefined();
	});

	it('revise-w01-unavailable sees exactly the time off it is about (rules out an injection that drops one of its days)', () => {
		expect(scenario('revise-w01-unavailable').expect.offDates).toEqual(['2026-12-03', '2026-12-04']);
	});
});
