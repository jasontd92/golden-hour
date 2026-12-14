import { batteryRank } from './battery.ts';
import type { LiftEvidence, LiftsFile, Result, ScoreType, Workout } from './history.ts';
import { formatScore } from './score.ts';

export interface ProgressRow {
	id: string;
	name: string;
	best: string;
	unit: string;
	setOn: string | undefined;
	better: Better;
	trend: number[];
	conflicted: boolean;
}

export interface HistoryRow {
	date: string;
	score: string | undefined;
	unit: string;
	reps?: number;
	source: string;
	best: boolean;
	conflict?: string;
}

export interface BestResult {
	result: Result | undefined;
	conflicted: boolean;
}

type Better = 'lower' | 'higher';

const unitSymbols: Record<ScoreType, string> = {
	time: 'min',
	load_lb: 'lb',
	rounds_reps: 'rounds',
	reps: 'reps',
	seconds: 's',
	points: 'pts',
	text: '',
	checkbox: ''
};

export const unitSymbol = (type: ScoreType): string => unitSymbols[type];

// why: a hand-typed display like "11 r + 5" already names its unit, and a second one would read twice
export const unitFor = (score: string, type: ScoreType): string => (/[a-z]/i.test(score) ? '' : unitSymbols[type]);

export const trendLength = 8;

export type TrendDirection = 'better' | 'worse' | 'level';

export function trendDirection(values: readonly number[], better: Better): TrendDirection | undefined {
	const first = values[0];
	const last = values.at(-1);
	if (values.length < 2 || first === undefined || last === undefined) return undefined;
	if (first === last) return 'level';
	return (last > first) === (better === 'higher') ? 'better' : 'worse';
}

const isoDate = (date: string) => (date.length === 7 ? `${date}-15` : date);

function benchmarkTrend(workout: Workout, results: readonly Result[]): number[] {
	return results
		.filter((r): r is Scored => r.workout === workout.id && isScored(r) && r.date !== undefined && r.conflict === undefined)
		.map((r) => ({ date: isoDate(r.date ?? ''), value: r.value }))
		.toSorted((a, b) => a.date.localeCompare(b.date))
		.slice(-trendLength)
		.map((o) => o.value);
}

function liftTrend(evidence: readonly LiftEvidence[]): number[] {
	return evidence
		.filter((e) => e.reps === 1 && e.date !== null)
		.toSorted((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
		.slice(-trendLength)
		.map((e) => e.load);
}

function bestLiftDate(evidence: readonly LiftEvidence[], best: number): string | undefined {
	return evidence
		.filter((e) => e.reps === 1 && e.load === best && e.date !== null)
		.map((e) => e.date ?? '')
		.toSorted()[0];
}
type Scored = Result & { value: number };

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function isScored(result: Result): result is Scored {
	return result.value !== undefined;
}

function atLeastAsGood(a: number, b: number, better: Better): boolean {
	return better === 'lower' ? a <= b : a >= b;
}

function byDateAscending(a: Result, b: Result): number {
	return (a.date ?? '￿').localeCompare(b.date ?? '￿');
}

export function bestResult(workout: Workout, results: readonly Result[]): BestResult {
	const better = workout.score.better;
	if (!better) return { result: undefined, conflicted: false };
	const scored = results
		.filter((r): r is Scored => r.workout === workout.id && isScored(r))
		.sort(byDateAscending);
	let best: Scored | undefined;
	for (const result of scored) {
		if (result.conflict !== undefined) continue;
		if (!best || (result.value !== best.value && atLeastAsGood(result.value, best.value, better))) best = result;
	}
	const conflicted = scored.some(
		(r) => r.conflict !== undefined && (!best || atLeastAsGood(r.value, best.value, better))
	);
	return { result: best, conflicted };
}

// why: an attempt with a measure that cannot rank (a for-time workout stopped at its cap) shows its own unit and why, not the workout's
export const unrankedUnit = (r: Result): string | undefined => (r.value === undefined && r.unit ? [r.unit, r.detail].filter(Boolean).join(' ') : undefined);

export function displayScore(result: Result, workout: Workout): string {
	if (result.score_display !== undefined) return result.score_display;
	if (result.value !== undefined) return formatScore(result.value, workout.score.type);
	return '—';
}

function resultCount(workout: Workout, results: readonly Result[]): number {
	return results.filter((r) => r.workout === workout.id && isScored(r)).length;
}

function isComparable(workout: Workout): boolean {
	return workout.score.better !== null && workout.definition_status === undefined;
}

export function isTopBenchmark(workout: Workout): boolean {
	return workout.favorite === true || batteryRank(workout.id) !== undefined;
}

export function benchmarkWorkouts(workouts: readonly Workout[], results: readonly Result[]): Workout[] {
	const count = new Map(workouts.map((w) => [w.id, resultCount(w, results)]));
	const datedCount = (w: Workout) =>
		results.filter((r) => r.workout === w.id && isScored(r) && r.date !== undefined).length;
	const byCountThenName = (a: Workout, b: Workout) =>
		(count.get(b.id) ?? 0) - (count.get(a.id) ?? 0) || a.name.localeCompare(b.name);
	const batteryOrder = (a: Workout, b: Workout) => (batteryRank(a.id) ?? 0) - (batteryRank(b.id) ?? 0);
	const groups: [inGroup: (w: Workout) => boolean, order: (a: Workout, b: Workout) => number][] = [
		[(w) => w.favorite === true, byCountThenName],
		[(w) => batteryRank(w.id) !== undefined, batteryOrder],
		[(w) => w.kind === 'test', byCountThenName],
		[(w) => w.kind === 'girl' && datedCount(w) >= 2, byCountThenName]
	];
	const chosen = new Set<string>();
	const ordered: Workout[] = [];
	for (const [inGroup, order] of groups) {
		const members = workouts
			.filter((w) => !chosen.has(w.id) && isComparable(w) && (count.get(w.id) ?? 0) > 0 && inGroup(w))
			.sort(order);
		for (const w of members) {
			chosen.add(w.id);
			ordered.push(w);
		}
	}
	return ordered;
}

export function benchmarkRows(workouts: readonly Workout[], results: readonly Result[]): ProgressRow[] {
	return benchmarkWorkouts(workouts, results).flatMap((workout) => {
		const { result, conflicted } = bestResult(workout, results);
		if (!result) return [];
		const best = displayScore(result, workout);
		return [
			{
				id: workout.id,
				name: workout.name,
				best,
				unit: unitFor(best, workout.score.type),
				setOn: result.date,
				better: workout.score.better ?? 'higher',
				trend: benchmarkTrend(workout, results),
				conflicted
			}
		];
	});
}

export function topBenchmarkRows(workouts: readonly Workout[], results: readonly Result[]): ProgressRow[] {
	const top = new Set(workouts.filter(isTopBenchmark).map((w) => w.id));
	return benchmarkRows(workouts, results).filter((row) => top.has(row.id));
}

export function bestOneRepMax(evidence: readonly LiftEvidence[]): number | undefined {
	const loads = evidence.filter((e) => e.reps === 1).map((e) => e.load);
	return loads.length > 0 ? Math.max(...loads) : undefined;
}

export function liftName(slug: string): string {
	const words = slug.replaceAll('-', ' ');
	return words.charAt(0).toUpperCase() + words.slice(1);
}

export function liftRows(lifts: LiftsFile): ProgressRow[] {
	return Object.entries(lifts)
		.flatMap(([id, evidence]) => {
			const best = bestOneRepMax(evidence);
			return best === undefined ? [] : [{ id, name: liftName(id), load: best }];
		})
		.sort((a, b) => b.load - a.load || a.name.localeCompare(b.name))
		.map(({ id, name, load }) => ({
			id,
			name,
			best: String(load),
			unit: 'lb',
			setOn: bestLiftDate(lifts[id] ?? [], load),
			better: 'higher' as const,
			trend: liftTrend(lifts[id] ?? []),
			conflicted: false
		}));
}

export const mainLifts: readonly string[] = ['back-squat', 'shoulder-press', 'deadlift', 'bench-press'];

const recentYears = 3;

export function isMainLift(id: string, evidence: readonly LiftEvidence[], asOf: string): boolean {
	const since = `${Number(asOf.slice(0, 4)) - recentYears}${asOf.slice(4)}`;
	return (
		mainLifts.includes(id) ||
		evidence.some((e) => e.reps === 1 && e.date !== null && e.date >= since)
	);
}

export function latestLiftDate(lifts: LiftsFile): string | undefined {
	const dates = Object.values(lifts).flatMap((evidence) => evidence.flatMap((e) => (e.date === null ? [] : [e.date])));
	return dates.reduce<string | undefined>((latest, date) => (latest === undefined || date > latest ? date : latest), undefined);
}

export function mainLiftRows(lifts: LiftsFile): ProgressRow[] {
	const asOf = latestLiftDate(lifts);
	return liftRows(lifts).filter((row) => mainLifts.includes(row.id) || (asOf !== undefined && isMainLift(row.id, lifts[row.id] ?? [], asOf)));
}

function dayLabel(iso: string): string {
	const [year, month, day] = iso.split('-');
	return `${months[Number(month) - 1]} ${Number(day)}, ${year}`;
}

function monthLabel(iso: string): string {
	const [year, month] = iso.split('-');
	return `${months[Number(month) - 1]} ${year}`;
}

export function dateLabel(result: Pick<Result, 'date' | 'date_precision' | 'date_text'>): string {
	const { date, date_precision: precision } = result;
	if (precision === 'unknown' || date === undefined) return result.date_text ?? 'Undated';
	if (precision === 'month') return monthLabel(date);
	if (precision === 'approx') return `~${dayLabel(date)}`;
	return dayLabel(date);
}

const sourcePrefixes: [prefix: string, label: string][] = [
	['golden-hour', 'Golden Hour'],
	['sugarwod-snapshot', 'SugarWOD profile'],
	['sugarwod', 'SugarWOD'],
	['google-sheet', 'Google Sheet'],
	['apple-notes', 'Apple Notes']
];

export function sourceLabel(source: string): string {
	return sourcePrefixes.find(([prefix]) => source.startsWith(prefix))?.[1] ?? source;
}

function byDateDescending(a: { date?: string | null }, b: { date?: string | null }): number {
	if (!a.date) return b.date ? 1 : 0;
	if (!b.date) return -1;
	return b.date.localeCompare(a.date);
}

export function resultHistory(workout: Workout, results: readonly Result[]): HistoryRow[] {
	const best = bestResult(workout, results).result;
	return results
		.filter((r) => r.workout === workout.id)
		.sort(byDateDescending)
		.map((r) => {
			const shown = displayScore(r, workout);
			const score = shown === '—' ? undefined : shown;
			return {
				date: dateLabel(r),
				score,
				unit: score === undefined ? '' : (unrankedUnit(r) ?? unitFor(score, workout.score.type)),
				source: sourceLabel(r.source),
				best: r === best,
				...(r.conflict === undefined ? {} : { conflict: r.conflict })
			};
		});
}

export function liftHistory(evidence: readonly LiftEvidence[]): HistoryRow[] {
	const best = bestOneRepMax(evidence);
	const bestDate = best === undefined ? undefined : bestLiftDate(evidence, best);
	return [...evidence].sort(byDateDescending).map((e) => ({
		date: e.date ? dayLabel(e.date) : 'Undated',
		score: String(e.load),
		unit: 'lb',
		...(e.reps === null ? {} : { reps: e.reps }),
		source: sourceLabel(e.source),
		best: e.reps === 1 && e.load === best && (e.date ?? undefined) === bestDate
	}));
}
