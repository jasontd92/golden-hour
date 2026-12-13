import { addDays, holidayName, mondayOf } from './calendar.ts';
import { dayFocus, mainLifts, phaseName, weekdays, type MainLift, type Phase } from './evolution.ts';
import { isHardSession, type PlanSession } from './plan.ts';

export interface GridDay {
	date: string;
	session: PlanSession | undefined;
	hard: boolean;
	test: string | undefined;
	label: string | undefined;
	short: string | undefined;
	holiday: string | undefined;
}

export interface GridWeek {
	week: number;
	monday: string;
	phase: Phase;
	firstOfPhase: boolean;
	days: GridDay[];
}

const weekdayIndex = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

export const testLabel = (session: PlanSession) => (session.tests ? (session.label ?? session.title) : undefined);

// why: the column header already names the day's focus, so a cell drops a leading "<focus> + " and shows what is particular to the day
export function shortTitle(session: PlanSession, focus: string | undefined): string {
	const prefix = `${focus} + `;
	return focus !== undefined && session.title.startsWith(prefix) ? session.title.slice(prefix.length) : session.title;
}

export const testIds = (session: PlanSession): string[] => session.tests ?? [];

const totalLifts: ReadonlySet<string> = new Set(['back-squat', 'shoulder-press', 'deadlift']);

export function attemptDates(plan: readonly PlanSession[], kind: 'benchmark' | 'lift', id: string): PlanSession[] {
	if (kind === 'lift') return plan.filter((session) => session.tests?.includes('crossfit-total') && totalLifts.has(id));
	return plan.filter((session) => session.tests?.includes(id));
}

export function nextAttempt(
	plan: readonly PlanSession[],
	kind: 'benchmark' | 'lift',
	id: string,
	today: string
): number | undefined {
	return attemptDates(plan, kind, id).find((s) => s.date >= today)?.week;
}

export function planGrid(plan: readonly PlanSession[]): GridWeek[] {
	const weeks = [...new Set(plan.map((s) => s.week))].toSorted((a, b) => a - b);
	return weeks.map((week, i) => {
		const sessions = plan.filter((s) => s.week === week);
		const monday = mondayOf(sessions[0]?.date ?? '');
		const phase = phaseName(week);
		const previous = weeks[i - 1];
		const days = weekdays.map((_, d): GridDay => {
			const date = addDays(monday, d);
			const session = sessions.find((s) => s.date === date);
			const holiday = holidayName(date);
			const test = session ? testLabel(session) : undefined;
			return {
				date,
				session,
				hard: session ? isHardSession(session) : false,
				test,
				label: session?.label ?? holiday,
				short: session ? shortTitle(session, dayFocus[d]) : undefined,
				holiday
			};
		});
		return { week, monday, phase, firstOfPhase: previous === undefined || phaseName(previous) !== phase, days };
	});
}

export const columnNames: readonly string[] = dayFocus;

export interface TrainingMax {
	lift: MainLift;
	value: number;
}

export interface WeekSummary {
	week: number;
	phase: string;
	monday: string;
	sunday: string;
	scheme: string | undefined;
	trainingMaxes: TrainingMax[];
	longRunMinutes: number | undefined;
	tests: number;
	planned: number;
}

function percentSets(sessions: readonly PlanSession[]) {
	return sessions.flatMap((s) =>
		s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p] : [])))
	);
}

function schemeLabel(sessions: readonly PlanSession[]): string | undefined {
	const main = percentSets(sessions)[0];
	if (!main) return undefined;
	const pcts = main.sets.map((s) => Math.round(s.pct * 100)).join('/');
	const reps = main.sets.map((s) => s.reps);
	const sameReps = reps.every((r) => r === reps[0]);
	const amrap = main.sets.at(-1)?.amrap ? '+' : '';
	return `${pcts}% × ${sameReps ? String(reps[0]) : reps.join('/')}${amrap}`;
}

export function weekSummary(plan: readonly PlanSession[], week: number): WeekSummary | undefined {
	const sessions = plan.filter((s) => s.week === week);
	const first = sessions[0];
	if (!first) return undefined;
	const monday = mondayOf(first.date);
	const sets = percentSets(sessions);
	const trainingMaxes = mainLifts.flatMap((lift) => {
		const found = sets.find((p) => p.lift === lift);
		return found ? [{ lift, value: found.trainingMax }] : [];
	});
	const longRun = sessions.find((s) => weekdayIndex(s.date) === 5 && s.tests === undefined);
	const runMinutes = longRun?.blocks.filter((b) => b.kind === 'conditioning').map((b) => b.minutes) ?? [];
	return {
		week,
		phase: phaseName(week),
		monday,
		sunday: addDays(monday, 6),
		scheme: schemeLabel(sessions),
		trainingMaxes,
		longRunMinutes: runMinutes.length > 0 ? Math.max(...runMinutes) : undefined,
		tests: sessions.filter((s) => s.tests !== undefined).length,
		planned: sessions.length
	};
}

export function trainingMaxByWeek(plan: readonly PlanSession[], lift: string): { week: number; value: number }[] {
	const weeks = [...new Set(plan.map((s) => s.week))].toSorted((a, b) => a - b);
	return weeks.flatMap((week) => {
		const found = percentSets(plan.filter((s) => s.week === week)).find((p) => p.lift === lift);
		return found ? [{ week, value: found.trainingMax }] : [];
	});
}
