import { cpSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PlanWeek, type Block, type PlanSession } from '#lib/domain/plan.ts';
import { frozenRepo } from '../fixtures/frozen-repo.ts';
import { checkWeek, type CheckResult } from './coach-checks.ts';
import { grade } from './coach-eval.ts';
import { scenarios, type Scenario } from './coach-scenarios.ts';

const readWeek = (file: string): PlanSession[] => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
const accepted = () => readWeek('scripts/fixtures/coach-tick/coach-week-02.json');
// why: scenarios are built from the coach's weeks in the working directory; this one holds the weeks 2 and 4 the coach had written by 2026-12-21, so its next week cannot fail these
const repo = process.cwd();
const frozen = frozenRepo();
cpSync('e2e/fixtures/plan/week-04.json', path.join(frozen, 'head-coach/weeks/week-04.json'));
process.chdir(frozen);
afterAll(() => {
	process.chdir(repo);
	rmSync(frozen, { recursive: true, force: true });
});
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

// why: the accepted week, retargeted to week 4 so it can stand as a clean write-week output (real coach text and structure), carrying the plan's week-4 mile-time-trial on its planned day, Wed 2026-12-23.
const acceptedAsWeek4 = (): PlanSession[] =>
	accepted().map((s) => {
		const date = addDays(s.date, 14);
		return { ...s, week: 4, id: s.id.replace('w02', 'w04'), date, ...(date === '2026-12-23' ? { tests: ['mile-time-trial'] } : {}) };
	});

const travel = () => scenario('revise-w02-travel');
// why: the accepted week dropped three of the plan's four tests (an escape); this revision starts 2026-12-09, so the known-good is that week with the two tests still ahead (ring-dip and L-sit maxes) restored on their planned day, Thu 2026-12-10. Tuesday's max-hspu is behind the change and the merge keeps it from the plan.
const planTestsRestored = (sessions: PlanSession[]): PlanSession[] =>
	sessions.map((s) => (s.date === '2026-12-10' ? { ...s, tests: ['max-ring-dips', 'max-l-sit'] } : s));
const knownGood = () => planTestsRestored(fromOn(travel(), accepted()));

describe('claim 1: the athlete-accepted head-coach week, with the plan\'s tests it lost restored, passes every invariant and property', () => {
	it('accepted week 2 with the plan tests restored, graded against revise-w02-travel, passes all gated checks (rules out a check that fails good output)', () => {
		const checks = grade(travel(), knownGood());
		expect(failing(checks)).toEqual([]);
	});

	it('the accepted week 2 as the athlete took it fails retests-kept for exactly max-ring-dips and max-l-sit, and nothing else (rules out an invariant that would pass the recorded escape)', () => {
		const checks = grade(travel(), fromOn(travel(), accepted()));
		expect(failing(checks)).toEqual(['retests-kept']);
		expect(result(checks, 'retests-kept').detail).toBe('missing tests max-ring-dips,max-l-sit');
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
			// why: the app refuses two sessions on one date, and week 3 already has one that Monday
			expectPlantFlipsOnly('dates-in-window', grade(travel(), knownGood()), grade(travel(), planted), ['app-serves-it']);
		});

		it('two sessions on one date fails it (rules out a check that only tests range, not duplicates)', () => {
			const planted = knownGood();
			byTitle(planted, 'Long run').date = '2026-12-11';
			expectPlantFlipsOnly('dates-in-window', grade(travel(), knownGood()), grade(travel(), planted), ['app-serves-it']);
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
		// why: dropping the 800 m day also drops the mile test the plan puts on it, so retests-kept failing as well is correct here
		it('one run session fails it, and nothing else but the dropped day\'s test (rules out a check that counts a strength day whose why mentions running)', () => {
			expectPlantFlipsOnly('two-or-more-runs', grade(s(), acceptedAsWeek4()), grade(s(), without('5 x 800 m', 'Long run')), ['retests-kept']);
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

	describe('retests-kept on non-retest weeks (any scenario with expected tests)', () => {
		it('write-w04-home: dropping mile-time-trial fails it, and nothing else (rules out a check that runs only on retest weeks, as before)', () => {
			const planted = acceptedAsWeek4().map((x) => ({ ...x, tests: x.tests?.filter((t) => t !== 'mile-time-trial') }));
			expectPlantFlipsOnly('retests-kept', grade(scenario('write-w04-home'), acceptedAsWeek4()), grade(scenario('write-w04-home'), planted));
		});

		it('revise-w02-travel: dropping only max-l-sit, the second id of a two-test day, fails it, and nothing else (rules out checking one id per session)', () => {
			const planted = knownGood().map((x) => ({ ...x, tests: x.tests?.filter((t) => t !== 'max-l-sit') }));
			expectPlantFlipsOnly('retests-kept', grade(travel(), knownGood()), grade(travel(), planted));
		});

		it('revise-w02-travel: the tests moved to another open day of the window still pass (rules out a check that pins a test to its planned date)', () => {
			const moved = fromOn(travel(), accepted()).map((x) => (x.date === '2026-12-11' ? { ...x, tests: ['max-ring-dips', 'max-l-sit'] } : x));
			expect(result(grade(travel(), moved), 'retests-kept').pass).toBe(true);
		});

		it('retests-kept is an invariant, so it gates (rules out leaving it contested, where failing() and reports ignore it)', () => {
			for (const id of ['write-w04-home', 'write-w12-retest', 'revise-w02-travel']) {
				const s = scenario(id);
				expect(result(grade(s, clone(s.original)), 'retests-kept').tier, id).toBe('invariant');
			}
		});

		it('a scenario with no planned tests does not run it (rules out a vacuous check on every week)', () => {
			for (const id of ['write-w05-home', 'write-w07-home', 'revise-w02-time-off', 'revise-w03-missed-squat']) {
				const s = scenario(id);
				expect(grade(s, clone(s.original)).map((c) => c.id), id).not.toContain('retests-kept');
			}
		});
	});

	describe('retestWeek, not the presence of tests, skips main-lifts-once and two-or-more-runs', () => {
		it('write-w12-retest is flagged and skips both checks', () => {
			const s = scenario('write-w12-retest');
			expect(s.expect.retestWeek).toBe(true);
			const ids = grade(s, clone(s.original)).map((c) => c.id);
			expect(ids).not.toContain('main-lifts-once');
			expect(ids).not.toContain('two-or-more-runs');
		});

		it('write-w04-home and write-w04-travel carry a test but are not retest weeks, and still run both checks (rules out deriving the retest flag from expect.tests)', () => {
			for (const id of ['write-w04-home', 'write-w04-travel']) {
				const s = scenario(id);
				expect(s.expect.tests, id).toEqual(['mile-time-trial']);
				expect(s.expect.retestWeek, id).toBeUndefined();
				const ids = grade(s, acceptedAsWeek4()).map((c) => c.id);
				expect(ids, id).toContain('main-lifts-once');
				expect(ids, id).toContain('two-or-more-runs');
			}
		});

		it('only write-w12-retest is flagged a retest week', () => {
			expect(all.filter((s) => s.expect.retestWeek).map((s) => s.id)).toEqual(['write-w12-retest']);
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

	it('each revision is asked about its own change and no day off from another week: the note names exactly these dates (rules out the week-1 deadlift or the 12-10 press, both answered by then, joining the question)', () => {
		const named = (id: string) => [...new Set(((scenario(id).request as { note?: string }).note ?? '').match(/\d{4}-\d{2}-\d{2}/g))];
		expect(named('revise-w02-travel')).toEqual(['2026-12-08', '2026-12-09', '2026-12-10'].filter((date) => date >= scenario('revise-w02-travel').expect.from!));
		expect(named('revise-w02-time-off')).toEqual(['2026-12-10']);
		expect(named('revise-w03-missed-squat')).toEqual(['2026-12-14']);
		expect(named('revise-w01-unavailable')).toEqual(['2026-12-03', '2026-12-04']);
	});

	it('the missed squat is a day marked off, with its reason in the note, and the request demands that lift and those still ahead, as the tick does (rules out a scenario resting on a blank Monday, which no longer asks anything)', () => {
		const request = scenario('revise-w03-missed-squat').request as { note?: string; keepLifts?: string[] };
		expect(request.note).toMatch(/2026-12-14 \(back_squat; unavailable\)/);
		expect(request.keepLifts?.toSorted()).toEqual(['back_squat', 'deadlift', 'shoulder_press']);
		for (const id of ['revise-w02-travel', 'revise-w02-time-off']) expect(scenario(id).expect.missedLifts, id).toBeUndefined();
	});

	it('revise-w02-travel, built on 2026-12-08, sees no time off (rules out the 2026-12-10 time off logged on 2026-12-11 leaking in)', () => {
		expect(travel().expect.offDates).toBeUndefined();
	});

	it('revise-w01-unavailable sees exactly the time off it is about (rules out an injection that drops one of its days)', () => {
		expect(scenario('revise-w01-unavailable').expect.offDates).toEqual(['2026-12-03', '2026-12-04']);
	});
});

describe('claim 5: every scenario hands the coach the plan\'s tests exactly as coach-tick would', () => {
	// why: computed from the source files, independently of plannedTests: a write takes every test of plan/week-NN.json, a revise every test of the current week on or after the change.
	const sessionsWithTests = (sessions: readonly PlanSession[], from = '') =>
		sessions.filter((s) => s.date >= from && (s.tests ?? []).length > 0).map((s) => ({ date: s.date, title: s.title, ids: s.tests }));
	const planFile = (n: number) => `plan/week-${String(n).padStart(2, '0')}.json`;
	const requestTests = (s: Scenario) => (s.request as { tests?: unknown }).tests;

	it('write-w04-home is handed the mile test on Wed 2026-12-23, and expects it (rules out a write request with no tests, the gap this fixes)', () => {
		const s = scenario('write-w04-home');
		expect(requestTests(s)).toEqual([{ date: '2026-12-23', title: 'Mile test', ids: ['mile-time-trial'] }]);
		expect(s.expect.tests).toEqual(['mile-time-trial']);
	});

	it('write-w12-retest is handed all three retests on their days (rules out tests taken from the live week, not the plan)', () => {
		const s = scenario('write-w12-retest');
		expect(requestTests(s)).toEqual([
			{ date: '2027-02-15', title: 'CrossFit Total + Pull-up max', ids: ['crossfit-total', 'strict-pullups-max'] },
			{ date: '2027-02-20', title: '10k', ids: ['run-10k'] }
		]);
		expect(s.expect.tests).toEqual(['crossfit-total', 'strict-pullups-max', 'run-10k']);
	});

	it('revise-w02-travel (from 2026-12-09) is handed only the plan tests still ahead, not Monday\'s Fran or Tuesday\'s max-hspu (rules out ignoring the change date, or reading the accepted coach week, which has none)', () => {
		const s = scenario('revise-w02-travel');
		expect(s.expect.from).toBe('2026-12-09');
		expect(requestTests(s)).toEqual([{ date: '2026-12-10', title: 'Easy run + Ring dip and L-sit max', ids: ['max-ring-dips', 'max-l-sit'] }]);
		expect(s.expect.tests).toEqual(['max-ring-dips', 'max-l-sit']);
	});

	for (const s of all) {
		it(`${s.id}: request.tests matches the source week and expect.tests lists their ids (rules out a scenario built differently from production)`, () => {
			const expected = s.request.mode === 'write' ? sessionsWithTests(PlanWeek.parse(JSON.parse(readFileSync(planFile(s.expect.week), 'utf8')))) : sessionsWithTests(s.original, s.expect.from);
			expect(requestTests(s)).toEqual(expected);
			const ids = [...new Set(expected.flatMap((t) => t.ids ?? []))];
			if (ids.length) expect(s.expect.tests).toEqual(ids);
			else expect(s.expect.tests).toBeUndefined();
		});
	}
});
