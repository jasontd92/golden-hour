import { describe, expect, it } from 'vitest';
import type { LiftsFile, Result } from '#lib/domain/history.ts';
import type { LogRecord, SessionRecord, SessionScore } from '#lib/domain/log.ts';
import { loggedHistory, withLogged, type HistoryInputs } from '#lib/domain/logged-results.ts';
import type { PlanSession } from '#lib/domain/plan.ts';
import { benchmarkDetail } from '#lib/domain/progress-detail.ts';
import { benchmarkRows, bestOneRepMax, bestResult, liftRows, resultHistory, unitFor } from '#lib/domain/progress.ts';
import { formatScore } from '#lib/domain/score.ts';
import { lifts, results, workouts } from './history-data.ts';
import { loadPlan } from './plan.ts';

// why: the signed block plan and the real imported history (data/normalized); the three test days are Fran (Feb 12), CrossFit Total + pull-up max (Feb 15), and the 400 then Grace (Feb 27). No coach weeks: the coach may move a test to another day
const plan = loadPlan(undefined, {});
const history: HistoryInputs = { workouts, results, lifts };
const workout = (id: string) => {
	const found = workouts.find((w) => w.id === id);
	if (!found) throw new Error(`no workout ${id}`);
	return found;
};
const session = (date: string) => {
	const found = plan.find((s) => s.date === date);
	if (!found) throw new Error(`no served session on ${date}`);
	return found;
};
const scoredAt = (date: string) =>
	session(date).blocks.flatMap((b, blockIndex) => b.prescriptions.flatMap((p, prescriptionIndex) => (p.kind === 'forTime' || p.kind === 'amrap' ? [{ blockIndex, prescriptionIndex }] : [])));

const fran = '2027-02-12';
const total = '2027-02-15';
const graceDay = '2027-02-27';

let serial = 0;
const id = () => `01938a5e-0000-7000-8000-${String(++serial).padStart(12, '0')}`;

function sessionRecord(date: string, score: SessionScore, otherScores?: SessionScore[], extra: Partial<SessionRecord> = {}): SessionRecord {
	return {
		kind: 'session',
		id: id(),
		sessionId: session(date).id,
		sessionDate: date,
		rpe: 9,
		score,
		...(otherScores ? { otherScores } : {}),
		loggedAt: `${date}T18:00:00.000-07:00`,
		deviceId: 'oracle',
		revision: 1,
		...extra
	};
}

// why: finds the real prescription index of a fixed set or max-reps set on the CrossFit Total day by its movement and planned load, so the fixture follows the plan
function prescriptionOf(movement: string, match: (p: { kind: string; load?: number; enterLoad?: boolean }) => boolean): { blockIndex: number; prescriptionIndex: number } {
	for (const [blockIndex, block] of session(total).blocks.entries()) {
		for (const [prescriptionIndex, p] of block.prescriptions.entries()) {
			if ('movement' in p && p.movement === movement && match(p as never)) return { blockIndex, prescriptionIndex };
		}
	}
	throw new Error(`no ${movement} prescription on ${total}`);
}

let minute = 0;
function set(movement: LogRecord['movement'], reps: number, load: number | undefined, at: { blockIndex: number; prescriptionIndex: number }): LogRecord {
	minute++;
	return {
		id: id(),
		sessionId: session(total).id,
		sessionDate: total,
		...at,
		setIndex: 0,
		movement,
		...(load === undefined ? {} : { load }),
		reps,
		loggedAt: `${total}T17:${String(minute).padStart(2, '0')}:00.000-07:00`,
		deviceId: 'oracle',
		revision: 1
	};
}

const fixed = (movement: string, load: number) => prescriptionOf(movement, (p) => p.kind === 'fixedSets' && p.load === load);
const attempt3 = (movement: string) => prescriptionOf(movement, (p) => p.kind === 'fixedSets' && p.enterLoad === true);

// why: a real ramp as the athlete logs it: 5s and 3s, then singles climbing to a third attempt entered by hand
function rampAndAttempts(movement: 'back_squat' | 'shoulder_press' | 'deadlift', loads: { ramp: [number, number, number, number]; attempts: [number, number]; third: number }): LogRecord[] {
	const [five, three, singleA, singleB] = loads.ramp;
	return [
		set(movement, 5, five, fixed(movement, five)),
		set(movement, 3, three, fixed(movement, three)),
		set(movement, 1, singleA, fixed(movement, singleA)),
		set(movement, 1, singleB, fixed(movement, singleB)),
		set(movement, 1, loads.attempts[0], fixed(movement, loads.attempts[0])),
		set(movement, 1, loads.attempts[1], fixed(movement, loads.attempts[1])),
		set(movement, 1, loads.third, attempt3(movement))
	];
}
const squat = () => rampAndAttempts('back_squat', { ramp: [100, 155, 190, 210], attempts: [230, 245], third: 260 });
const press = () => rampAndAttempts('shoulder_press', { ramp: [65, 95, 120, 135], attempts: [145, 155], third: 165 });
const deadlift = () => rampAndAttempts('deadlift', { ramp: [135, 200, 250, 280], attempts: [300, 325], third: 340 });
const pullUps = (reps: number) => set('pull_up', reps, undefined, prescriptionOf('pull_up', (p) => p.kind === 'maxReps'));

const merged = (records: (LogRecord | SessionRecord)[]) => withLogged(history, loggedHistory(plan, records, workouts));
const rowFor = (inputs: HistoryInputs, workoutId: string) => benchmarkRows([workout(workoutId)], inputs.results)[0];
const loggedOf = (inputs: HistoryInputs, workoutId: string) => inputs.results.filter((r) => r.workout === workoutId && r.source === 'golden-hour');

describe('the real plan has the test days these claims use', () => {
	it('Feb 12 tests Fran, Feb 15 CrossFit Total and pull-ups, Feb 27 the 400 then Grace', () => {
		expect(session(fran).tests).toEqual(['fran']);
		expect(session(total).tests).toEqual(expect.arrayContaining(['crossfit-total', 'strict-pullups-max']));
		expect(session(graceDay).tests).toEqual(['run-400m', 'grace']);
		expect(scoredAt(fran)).toHaveLength(1);
		expect(scoredAt(graceDay)).toHaveLength(2);
	});
});

describe('claim 1: a scored test logged on a plan test day becomes a result for that workout', () => {
	const [franAt] = scoredAt(fran);

	it("Fran 4:30 logged on Feb 12 becomes Fran's best (4:30 min, set on 2027-02-12), beating the imported 4:43 (rules out Progress built from imported history only)", () => {
		expect(rowFor(history, 'fran')).toMatchObject({ best: '4:43', setOn: '2023-05-11' });
		const inputs = merged([sessionRecord(fran, { ...franAt!, type: 'time', value: 270 })]);
		expect(rowFor(inputs, 'fran')).toMatchObject({ best: '4:30', unit: 'min', setOn: fran });
		expect(rowFor(inputs, 'fran')?.trend.at(-1)).toBe(270);
	});

	it("the history list shows the logged Fran first, labelled 'Golden Hour' like the import sources, and marked Best (rules out a raw source, the chart legend's 'Logged' reused as a source, or no Best mark)", () => {
		const inputs = merged([sessionRecord(fran, { ...franAt!, type: 'time', value: 270 })]);
		const [first, ...rest] = resultHistory(workout('fran'), inputs.results);
		expect(first).toMatchObject({ date: 'Feb 12, 2027', score: '4:30', unit: 'min', source: 'Golden Hour', best: true });
		expect(rest.map((r) => r.source)).toEqual(expect.arrayContaining([expect.stringMatching(/^(SugarWOD|Google Sheet|Apple Notes)/)]));
		expect(rest.map((r) => r.best)).not.toContain(true);
		const detail = benchmarkDetail(workout('fran'), inputs.results, '2026-11-30');
		expect(detail).toMatchObject({ best: '4:30', bestOn: fran, latest: '4:30', latestOn: fran });
	});

	it('a worse Fran (7:00) appears in history and as the newest trend point, but 4:43 stays best (rules out the latest result always becoming best)', () => {
		const inputs = merged([sessionRecord(fran, { ...franAt!, type: 'time', value: 420 })]);
		expect(rowFor(inputs, 'fran')).toMatchObject({ best: '4:43', setOn: '2023-05-11' });
		expect(rowFor(inputs, 'fran')?.trend.at(-1)).toBe(420);
		const rows = resultHistory(workout('fran'), inputs.results);
		expect(rows[0]).toMatchObject({ date: 'Feb 12, 2027', score: '7:00', source: 'Golden Hour', best: false });
		expect(benchmarkDetail(workout('fran'), inputs.results, '2026-11-30')).toMatchObject({ best: '4:43', latest: '7:00', latestOn: fran });
	});

	it('a scored session on a day the plan does not test makes no result (rules out every logged score counting as a test)', () => {
		const notATestDay = plan.find((s) => !s.tests && scoredAt(s.date).length === 1);
		expect(notATestDay).toBeDefined();
		const [at] = scoredAt(notATestDay!.date);
		const logged = loggedHistory(plan, [sessionRecord(notATestDay!.date, { ...at!, type: 'time', value: 200 })], workouts);
		expect(logged.results).toEqual([]);
	});

	it('an undone (deleted) Fran session does not count (rules out deleted records reaching Progress)', () => {
		const inputs = merged([sessionRecord(fran, { ...franAt!, type: 'time', value: 200 }, undefined, { deletedAt: '2027-02-12T19:00:00.000-07:00', revision: 2 })]);
		expect(loggedOf(inputs, 'fran')).toEqual([]);
		expect(rowFor(inputs, 'fran')).toMatchObject({ best: '4:43' });
	});
});

describe('claim 2: two scored tests on one day pair with the scores by plan order', () => {
	it('400 1:02 then Grace 2:20 on Feb 27 yields one 400 result (62 s) and one Grace result (140 s) (rules out both scores landing on the 400, or swapped)', () => {
		const [fourHundredAt, graceAt] = scoredAt(graceDay);
		const inputs = merged([sessionRecord(graceDay, { ...fourHundredAt!, type: 'time', value: 62 }, [{ ...graceAt!, type: 'time', value: 140 }])]);
		expect(loggedOf(inputs, 'run-400m')).toEqual([expect.objectContaining({ date: graceDay, value: 62 })]);
		expect(loggedOf(inputs, 'grace')).toEqual([expect.objectContaining({ date: graceDay, value: 140 })]);
		expect(rowFor(inputs, 'run-400m')).toMatchObject({ best: '1:02', setOn: graceDay });
		expect(rowFor(inputs, 'grace')).toMatchObject({ best: '2:20', setOn: graceDay });
	});
});

describe('claim 2b: a scored piece in a warm-up or cool-down is not one of the scores the tests pair with', () => {
	const routine = (kind: 'warmup' | 'cooldown') => session(fran).blocks.find((b) => b.kind === kind)!;
	const scoredPiece = (kind: 'amrap' | 'forTime') => plan.flatMap((s) => s.blocks.flatMap((b) => b.prescriptions)).find((p) => p.kind === kind)!;
	const withScored = (kind: 'warmup' | 'cooldown', piece: 'amrap' | 'forTime') => ({ ...routine(kind), prescriptions: [...routine(kind).prescriptions, scoredPiece(piece)] });
	const progressWith = (date: string, blocks: PlanSession['blocks'], record: SessionRecord) =>
		withLogged(history, loggedHistory(plan.map((s) => (s.date === date ? { ...s, blocks } : s)), [record], workouts));

	it.each([
		['warmup', 'amrap'],
		['warmup', 'forTime'],
		['cooldown', 'amrap'],
		['cooldown', 'forTime']
	] as const)("Fran 4:30 on a day whose %s also holds a scored %s is still Fran's best (rules out the routine piece counted as a second score, which leaves Fran unpaired)", (kind, piece) => {
		const [franAt] = scoredAt(fran);
		const blocks = session(fran).blocks.map((b) => (b.kind === kind ? withScored(kind, piece) : b));
		const inputs = progressWith(fran, blocks, sessionRecord(fran, { ...franAt!, type: 'time', value: 270 }));
		expect(loggedOf(inputs, 'fran')).toEqual([expect.objectContaining({ date: fran, value: 270 })]);
		expect(rowFor(inputs, 'fran')).toMatchObject({ best: '4:30', setOn: fran });
	});

	it('400 1:02 then Grace 2:20, with a scored piece in both the warm-up before and the cool-down after, stay on their own tests (rules out pairing that starts at the warm-up and shifts each score to the next test)', () => {
		const blocks = [withScored('warmup', 'forTime'), ...session(graceDay).blocks, withScored('cooldown', 'amrap')];
		const [fourHundredAt, graceAt] = scoredAt(graceDay).map((at) => ({ ...at, blockIndex: at.blockIndex + 1 }));
		const inputs = progressWith(graceDay, blocks, sessionRecord(graceDay, { ...fourHundredAt!, type: 'time', value: 62 }, [{ ...graceAt!, type: 'time', value: 140 }]));
		expect(loggedOf(inputs, 'run-400m')).toEqual([expect.objectContaining({ date: graceDay, value: 62 })]);
		expect(loggedOf(inputs, 'grace')).toEqual([expect.objectContaining({ date: graceDay, value: 140 })]);
	});
});

describe('claim 3: a for-time score stopped at the cap is history, never a best time', () => {
	const [franAt] = scoredAt(fran);

	it("Fran capped at 30 reps on Feb 12 shows in Fran's history but 4:43 stays best (rules out 30 reps ranked as a 0:30 time)", () => {
		const inputs = merged([sessionRecord(fran, { ...franAt!, type: 'reps', value: 30 })]);
		expect(rowFor(inputs, 'fran')).toMatchObject({ best: '4:43', setOn: '2023-05-11' });
		const rows = resultHistory(workout('fran'), inputs.results);
		expect(rows[0]).toMatchObject({ date: 'Feb 12, 2027', source: 'Golden Hour', best: false });
		expect(rows[0]?.score).not.toBe('0:30');
		expect(rows.filter((r) => r.best)).toEqual([expect.objectContaining({ score: '4:43' })]);
	});

	it("the capped row's score is just the number '30', with 'reps at the cap' as its unit like every other row's unit (rules out words in the number, or Fran's 'min' on a rep count)", () => {
		const inputs = merged([sessionRecord(fran, { ...franAt!, type: 'reps', value: 30 })]);
		expect(resultHistory(workout('fran'), inputs.results)[0]).toMatchObject({ score: '30', unit: 'reps at the cap' });
	});

	it('with only the capped Fran, Fran has no best at all (rules out a capped rep count ranked as a time when nothing else competes)', () => {
		const inputs = withLogged({ workouts, results: [], lifts: {} }, loggedHistory(plan, [sessionRecord(fran, { ...franAt!, type: 'reps', value: 180 })], workouts));
		expect(inputs.results.filter((r) => r.workout === 'fran')).toHaveLength(1);
		expect(bestResult(workout('fran'), inputs.results).result).toBeUndefined();
	});
});

describe("claim 3b: Fran's Latest is the athlete's latest attempt, capped or not", () => {
	const [franAt] = scoredAt(fran);
	const capped = () => sessionRecord(fran, { ...franAt!, type: 'reps', value: 30 });

	it("a capped Fran on 2027-02-12, newer than every ranked Fran, is Latest: '30', 'reps at the cap', 2027-02-12, while Best stays 4:43 (rules out Latest taken from ranked results only)", () => {
		const detail = benchmarkDetail(workout('fran'), merged([capped()]).results, '2026-11-30');
		expect(detail).toMatchObject({ latest: '30', latestUnit: 'reps at the cap', latestOn: fran, best: '4:43' });
	});

	it('a ranked Fran (5:00, imported) dated after the capped one is Latest instead (rules out a capped attempt always winning Latest)', () => {
		const later: Result = { workout: 'fran', date: '2027-03-01', date_precision: 'day', score_display: '5:00', value: 300, unit: 's', source: 'sugarwod#row998' };
		const inputs = withLogged({ ...history, results: [...results, later] }, loggedHistory(plan, [capped()], workouts));
		expect(benchmarkDetail(workout('fran'), inputs.results, '2026-11-30')).toMatchObject({ latest: '5:00', latestUnit: 'min', latestOn: '2027-03-01' });
	});
});

describe('claim 3c: imported history keeps the Latest it had (newest ranked result) on every workout', () => {
	const midMonth = (date: string) => (date.length === 7 ? `${date}-15` : date);
	const newestRanked = (id: string) =>
		results
			.filter((r) => r.workout === id && r.value !== undefined && r.date && r.conflict === undefined)
			.toSorted((a, b) => midMonth(a.date!).localeCompare(midMonth(b.date!)))
			.at(-1);

	it('no imported result has a unit without a value, the shape a capped attempt takes (the data premise)', () => {
		expect(results.filter((r) => r.value === undefined && r.unit !== undefined)).toEqual([]);
	});

	it('some imported workouts have an unscored result newer than their newest ranked one, so the next claim has teeth', () => {
		const withNewerUnscored = workouts.filter((w) => {
			const ranked = newestRanked(w.id);
			return results.some((r) => r.workout === w.id && r.value === undefined && r.date && r.conflict === undefined && (!ranked || midMonth(r.date) > midMonth(ranked.date!)));
		});
		expect(withNewerUnscored.length).toBeGreaterThan(0);
	});

	it("every workout's detail shows its newest ranked imported result as Latest (rules out any unscored result, not just a capped one, taking Latest)", () => {
		for (const w of workouts) {
			const detail = benchmarkDetail(w, results, '2026-11-30');
			const newest = newestRanked(w.id);
			const shown = newest ? formatScore(newest.value!, w.score.type) : undefined;
			expect({ latest: detail.latest, latestUnit: detail.latestUnit, latestOn: detail.latestOn }, w.id).toEqual({
				latest: shown,
				latestUnit: shown === undefined ? '' : unitFor(shown, w.score.type),
				latestOn: newest ? midMonth(newest.date!) : undefined
			});
		}
	});
});

describe('claim 4: CrossFit Total day gives 1RM evidence per lift, a total, and a pull-up max', () => {
	it('the heaviest single of each lift becomes the one entry for that lift on Feb 15 (rules out every warm-up single, or the 5-rep ramp, becoming 1RM evidence)', () => {
		const inputs = merged([...squat(), ...press(), ...deadlift()]);
		for (const [lift, load] of [['back-squat', 260], ['shoulder-press', 165], ['deadlift', 340]] as const) {
			const onDay = (inputs.lifts[lift] ?? []).filter((e) => e.date === total);
			expect(onDay, lift).toEqual([expect.objectContaining({ load, reps: 1 })]);
		}
		// why: the imported bests (squat 295, deadlift 365) are heavier, so they stay best; the logged single is the newest point on the trend
		const lifted = liftRows(inputs.lifts as LiftsFile);
		expect(lifted.find((r) => r.id === 'deadlift')).toMatchObject({ best: '365' });
		expect(lifted.find((r) => r.id === 'deadlift')?.trend.at(-1)).toBe(340);
		expect(lifted.find((r) => r.id === 'back-squat')?.trend.at(-1)).toBe(260);
	});

	it('the sum 260 + 165 + 340 = 765 becomes a CrossFit Total result on Feb 15 (rules out no total, or the sum of every single)', () => {
		const inputs = merged([...squat(), ...press(), ...deadlift()]);
		expect(loggedOf(inputs, 'crossfit-total')).toEqual([expect.objectContaining({ date: total, value: 765 })]);
		expect(rowFor(inputs, 'crossfit-total')).toMatchObject({ best: '845' });
		expect(rowFor(inputs, 'crossfit-total')?.trend.at(-1)).toBe(765);
	});

	it('a missed third attempt logged as 0 reps does not count; the heaviest successful single does (rules out the heaviest load regardless of reps)', () => {
		const missed = deadlift().map((s) => (s.load === 340 ? { ...s, reps: 0 } : s));
		const inputs = merged([...squat(), ...press(), ...missed]);
		expect((inputs.lifts['deadlift'] ?? []).filter((e) => e.date === total)).toEqual([expect.objectContaining({ load: 325, reps: 1 })]);
		expect(loggedOf(inputs, 'crossfit-total')).toEqual([expect.objectContaining({ value: 260 + 165 + 325 })]);
	});

	it('with no deadlift single logged there is no total, but squat and press still give evidence (rules out a total of two lifts)', () => {
		const inputs = merged([...squat(), ...press()]);
		expect(loggedOf(inputs, 'crossfit-total')).toEqual([]);
		expect(bestOneRepMax((inputs.lifts['back-squat'] ?? []).filter((e) => e.date === total))).toBe(260);
		expect((inputs.lifts['deadlift'] ?? []).filter((e) => e.date === total)).toEqual([]);
	});

	it('a pull-up max-reps set of 21 on Feb 15 becomes a strict-pullups-max result of 21, the new best over the imported 20 (rules out pull-ups ignored)', () => {
		const inputs = merged([pullUps(21)]);
		expect(loggedOf(inputs, 'strict-pullups-max')).toEqual([expect.objectContaining({ date: total, value: 21 })]);
		expect(rowFor(inputs, 'strict-pullups-max')).toMatchObject({ best: '21', setOn: total });
	});
});

describe('claim 5: the app wins over imported history for the same workout and day', () => {
	it('an imported Fran on Feb 12 and a logged Fran on Feb 12 leave only the logged one (rules out both counting, or the import winning)', () => {
		const imported: Result = { workout: 'fran', date: fran, date_precision: 'day', score_display: '3:59', value: 239, unit: 's', source: 'sugarwod#row999' };
		const [franAt] = scoredAt(fran);
		const inputs = withLogged({ ...history, results: [...results, imported] }, loggedHistory(plan, [sessionRecord(fran, { ...franAt!, type: 'time', value: 300 })], workouts));
		const onDay = inputs.results.filter((r) => r.workout === 'fran' && r.date === fran);
		expect(onDay).toEqual([expect.objectContaining({ source: 'golden-hour', value: 300 })]);
		expect(rowFor(inputs, 'fran')).toMatchObject({ best: '4:43' });
	});

	it('an imported back squat on Feb 15 is replaced by the logged single; other days are kept (rules out duplicate or dropped evidence)', () => {
		const withImport: HistoryInputs = { ...history, lifts: { ...lifts, 'back-squat': [...(lifts['back-squat'] ?? []), { date: total, load: 300, reps: 1, source: 'google-sheet/tests' }] } };
		const inputs = withLogged(withImport, loggedHistory(plan, squat(), workouts));
		expect((inputs.lifts['back-squat'] ?? []).filter((e) => e.date === total)).toEqual([expect.objectContaining({ load: 260, source: 'golden-hour' })]);
		expect((inputs.lifts['back-squat'] ?? []).filter((e) => e.date !== total)).toEqual(lifts['back-squat']);
	});

	it('an imported Fran on another day is kept alongside the logged one (rules out the app replacing the whole workout)', () => {
		const [franAt] = scoredAt(fran);
		const inputs = merged([sessionRecord(fran, { ...franAt!, type: 'time', value: 300 })]);
		expect(inputs.results.filter((r) => r.workout === 'fran')).toHaveLength(results.filter((r) => r.workout === 'fran').length + 1);
	});
});

describe('claim 6: with no logs nothing changes', () => {
	it('no records give no logged results, and the merged history equals the imported one (rules out a merge that reorders or drops rows)', () => {
		const logged = loggedHistory(plan, [], workouts);
		expect(logged.results).toEqual([]);
		expect(logged.lifts).toEqual({});
		const inputs = withLogged(history, logged);
		expect(benchmarkRows(workouts, inputs.results)).toEqual(benchmarkRows(workouts, results));
		expect(liftRows(inputs.lifts as LiftsFile)).toEqual(liftRows(lifts));
	});
});
