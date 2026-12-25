import type { LiftEvidence, LiftsFile, Result, ScoreUnit, Workout } from './history.ts';
import { dayLog, type LogRecord, type SessionRecord, type SessionScore } from './log.ts';
import { isRoutine, type PlanSession } from './plan.ts';
import { formatScore } from './score.ts';

// why: the source every result logged in this app carries, so Progress can label it and a later import can find it
export const loggedSource = 'golden-hour';

export interface LoggedHistory {
	results: Result[];
	lifts: LiftsFile;
}

export interface HistoryInputs {
	workouts: readonly Workout[];
	results: readonly Result[];
	lifts: LiftsFile;
}

const sessionScored = new Set(['time', 'rounds_reps']);
const units: Partial<Record<string, ScoreUnit>> = { time: 's', rounds_reps: 'rounds.reps', reps: 'reps', load_lb: 'lb' };
const totalLifts = ['back_squat', 'shoulder_press', 'deadlift'] as const;

const liftSlug = (movement: string) => movement.replaceAll('_', '-');

function scoredPrescriptions(session: PlanSession): { blockIndex: number; prescriptionIndex: number }[] {
	return session.blocks.flatMap((block, blockIndex) =>
		isRoutine(block) ? [] : block.prescriptions.flatMap((p, prescriptionIndex) => (p.kind === 'amrap' || p.kind === 'forTime' ? [{ blockIndex, prescriptionIndex }] : []))
	);
}

// why: a test is scored on the session step when its catalog score is a time or rounds; the step lists those scores in plan order, so they pair with the tests in order
function scoredTests(session: PlanSession, catalog: ReadonlyMap<string, Workout>): (string | undefined)[] {
	const candidates = (session.tests ?? []).filter((id) => {
		const type = catalog.get(id)?.score.type;
		return type === undefined || sessionScored.has(type);
	});
	return candidates.length === scoredPrescriptions(session).length ? candidates : [];
}

function scoreResult(workout: Workout, date: string, score: SessionScore): Result {
	const base = { workout: workout.id, date, date_precision: 'day' as const, source: loggedSource };
	// why: a for-time workout stopped at its cap is a rep count, not a time; it belongs in the history but cannot rank against times
	if (score.type !== workout.score.type) return { ...base, score_display: formatScore(score.value, score.type), unit: 'reps', detail: 'at the cap' };
	const unit = units[score.type];
	return { ...base, score_display: formatScore(score.value, score.type), value: score.value, ...(unit ? { unit } : {}) };
}

function setsResults(session: PlanSession, sets: readonly LogRecord[], catalog: ReadonlyMap<string, Workout>): { results: Result[]; lifts: LiftsFile } {
	const results: Result[] = [];
	const lifts: Record<string, LiftEvidence[]> = {};
	const tests = new Set(session.tests ?? []);
	const kindOf = (set: LogRecord) => session.blocks[set.blockIndex]?.prescriptions[set.prescriptionIndex]?.kind;
	const base = { date: session.date, date_precision: 'day' as const, source: loggedSource };

	const pullUps = sets.filter((s) => s.movement === 'pull_up' && kindOf(s) === 'maxReps' && s.reps > 0).map((s) => s.reps);
	if (tests.has('strict-pullups-max') && catalog.has('strict-pullups-max') && pullUps.length > 0) {
		const best = Math.max(...pullUps);
		results.push({ workout: 'strict-pullups-max', ...base, score_display: String(best), value: best, unit: 'reps' });
	}

	if (tests.has('crossfit-total')) {
		const best = new Map<string, number>();
		for (const set of sets) {
			if (set.reps !== 1 || set.load === undefined || kindOf(set) !== 'fixedSets' || !(totalLifts as readonly string[]).includes(set.movement)) continue;
			best.set(set.movement, Math.max(best.get(set.movement) ?? 0, set.load));
		}
		// why: the warm-up singles are on the way to the max; the day's evidence for each lift is its heaviest single
		for (const [movement, load] of best) lifts[liftSlug(movement)] = [{ date: session.date, load, reps: 1, source: loggedSource }];
		const loads = totalLifts.map((lift) => best.get(lift));
		if (catalog.has('crossfit-total') && loads.every((load) => load !== undefined)) {
			const total = loads.reduce<number>((sum, load) => sum + (load ?? 0), 0);
			results.push({ workout: 'crossfit-total', ...base, score_display: String(total), value: total, unit: 'lb', detail: loads.join('/') });
		}
	}
	return { results, lifts };
}

// why: turns what was logged on test days into the same results and lift evidence the imported history holds, so Progress can rank them together
export function loggedHistory(plan: readonly PlanSession[], records: readonly (LogRecord | SessionRecord)[], workouts: readonly Workout[]): LoggedHistory {
	const catalog = new Map(workouts.map((w) => [w.id, w]));
	const live = records.filter((r) => r.deletedAt === undefined);
	const results: Result[] = [];
	const lifts: Record<string, LiftEvidence[]> = {};
	for (const session of plan) {
		if (!session.tests) continue;
		const { session: logged, sets } = dayLog(live, session.date);
		if (logged) {
			const tests = scoredTests(session, catalog);
			const scores = [logged.score, ...(logged.otherScores ?? [])].filter((s) => s !== undefined);
			const order = scoredPrescriptions(session);
			for (const score of scores) {
				const index = order.findIndex((p) => p.blockIndex === score.blockIndex && p.prescriptionIndex === score.prescriptionIndex);
				const workout = catalog.get(tests[index] ?? '');
				if (workout) results.push(scoreResult(workout, session.date, score));
			}
		}
		const fromSets = setsResults(session, sets, catalog);
		results.push(...fromSets.results);
		for (const [id, evidence] of Object.entries(fromSets.lifts)) (lifts[id] ??= []).push(...evidence);
	}
	return { results, lifts };
}

// why: when the imported history and the app both hold a result for the same workout on the same day, the app's is the one the athlete entered, so it wins
export function withLogged(history: HistoryInputs, logged: LoggedHistory): HistoryInputs {
	const loggedDays = new Set(logged.results.map((r) => `${r.workout}@${r.date ?? ''}`));
	const results = [...history.results.filter((r) => !loggedDays.has(`${r.workout}@${r.date ?? ''}`)), ...logged.results];
	const lifts: Record<string, LiftEvidence[]> = { ...history.lifts };
	for (const [id, evidence] of Object.entries(logged.lifts)) {
		const days = new Set(evidence.map((e) => e.date));
		lifts[id] = [...(lifts[id] ?? []).filter((e) => !days.has(e.date)), ...evidence];
	}
	return { workouts: history.workouts, results, lifts };
}

export const hasLogged = (logged: LoggedHistory): boolean => logged.results.length > 0 || Object.keys(logged.lifts).length > 0;
