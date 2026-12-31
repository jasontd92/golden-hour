import { type IntervalTimes, maxRunMiles, maxRunSeconds, maxSplitSeconds, maxStationReps, type RunLog, type SessionScore, type Splits, type StationReps } from '#lib/domain/log.ts';
import { movementLabels } from '#lib/ui/movement-labels.ts';
import { isContingency, isRoutine, type PlanSession } from '#lib/domain/plan.ts';
import { timesRounds } from '#lib/domain/interval-timer.ts';
import { durationText, steadyName } from '#lib/domain/run-text.ts';
import { formatScore, parseScore } from '#lib/domain/score.ts';

export { durationText, paceText, runName, steadyName } from '#lib/domain/run-text.ts';

export type ScoredType = 'time' | 'rounds_reps' | 'reps';

export interface ScoredPrescription {
	blockIndex: number;
	prescriptionIndex: number;
	type: ScoredType;
}

const scoredKinds = { amrap: 'rounds_reps', forTime: 'time' } as const;

// why: a session can hold two scored tests (week 13: the 400, then Grace); each gets its own score, in plan order
export function scoredPrescriptions(session: PlanSession): ScoredPrescription[] {
	return session.blocks.flatMap((block, blockIndex) =>
		isRoutine(block) ? [] : block.prescriptions.flatMap((p, prescriptionIndex) => (p.kind === 'amrap' || p.kind === 'forTime' ? [{ blockIndex, prescriptionIndex, type: scoredKinds[p.kind] }] : []))
	);
}

export const scoredPrescription = (session: PlanSession): ScoredPrescription | undefined => scoredPrescriptions(session)[0];

export const scoredName = (session: PlanSession, scored: Pick<ScoredPrescription, 'blockIndex'>): string => session.blocks[scored.blockIndex]?.name ?? '';

// why: only a for-time workout with a time cap can hit it; a timed run has no cap to offer
export function hasCap(session: PlanSession, scored: ScoredPrescription): boolean {
	const p = session.blocks[scored.blockIndex]?.prescriptions[scored.prescriptionIndex];
	return p?.kind === 'forTime' && p.timeCapMinutes !== undefined;
}

export const minRpe = 1;
export const maxRpe = 10;
export const rpeScale: readonly number[] = Array.from({ length: maxRpe - minRpe + 1 }, (_, i) => minRpe + i);

export const runLines = ({ blocks }: Pick<PlanSession, 'blocks'>): string[] =>
	blocks
		.filter((block) => block.kind === 'conditioning')
		.flatMap((block) => block.prescriptions.flatMap((p) => (p.kind === 'freeText' && !isContingency(p.text) ? [p.text] : [])));

// why: seeing the plan's number while rating the day pulls the rating towards it, but the paces and intervals beside it are still needed
export function withoutRpe(text: string): string {
	const sentences = text.replace(/(?:,(?: easy runs at)?| at) RPE \d+(?:\.\d)?(?:-\d+)?(?: or (?:less|more))?(?=[,;]|\.(?!\d))/gi, '').split(/(?<=\.)\s+/);
	const rates = (sentence: string) => /\bRPE\b/i.test(sentence);
	// why: what follows an opening RPE sentence leans on it ("RPE 4, whole session. Above 4: you were too fast.")
	return rates(sentences[0]!) ? '' : sentences.filter((sentence) => !rates(sentence)).join(' ');
}

const sixtyOrMore = (text: string) => text.split(':').slice(1).some((field) => Number(field) >= 60);
const repsOverflow = (text: string) => Number(text.split('+')[1] ?? 0) >= 1000;

export function readScore(text: string, scored: ScoredPrescription): SessionScore | undefined | 'invalid' {
	const trimmed = text.trim();
	if (!trimmed) return undefined;
	const parsed = parseScore(trimmed, scored.type);
	if (!parsed) return 'invalid';
	if (scored.type === 'time' ? sixtyOrMore(trimmed) : scored.type === 'reps' ? !Number.isInteger(parsed.value) || parsed.value < 0 : repsOverflow(trimmed)) return 'invalid';
	return { ...scored, value: parsed.value };
}

export const scoreText = (score: SessionScore) => formatScore(score.value, score.type);

export function clockDigits(text: string): string {
	const digits = text.replace(/\D/g, '').replace(/^0+/, '').slice(0, 4);
	if (!digits) return '';
	const padded = digits.padStart(3, '0');
	return `${Number(padded.slice(0, -2))}:${padded.slice(-2)}`;
}

export const scoreField: Record<ScoredType, { label: string; placeholder: string; inputmode: 'numeric' | 'tel'; hint: string }> = {
	time: { label: 'Time', placeholder: '0:00', inputmode: 'numeric', hint: 'Use m:ss' },
	rounds_reps: { label: 'Rounds + reps', placeholder: '5+12', inputmode: 'tel', hint: 'Use rounds+reps' },
	reps: { label: 'Reps at the cap', placeholder: '0', inputmode: 'numeric', hint: 'Use whole reps' }
};

// why: the plan's run text asks for miles, minutes and pace (DESIGN.md §1.10); a scored test already takes its own time
export const asksForRun = (session: PlanSession): boolean =>
	steadyName(session) !== undefined || (session.blocks.some((block) => block.kind === 'conditioning') && scoredPrescription(session) === undefined);

const miles = /^(\d{1,3})(\.\d{0,2})?$/;

export function readDistance(text: string): number | undefined | 'invalid' {
	const trimmed = text.trim();
	if (!trimmed) return undefined;
	if (!miles.test(trimmed)) return 'invalid';
	const value = Number(trimmed);
	return value > 0 && value <= maxRunMiles ? value : 'invalid';
}

const duration = /^(?:(\d{1,2}):([0-5]\d)|(\d{1,3})):([0-5]\d)$/;

export function readDuration(text: string): number | undefined | 'invalid' {
	const trimmed = text.trim();
	if (!trimmed) return undefined;
	const match = duration.exec(trimmed);
	if (!match) return 'invalid';
	const [, hours, hourMinutes, minutes, seconds] = match;
	const total = hours === undefined ? Number(minutes) * 60 + Number(seconds) : Number(hours) * 3600 + Number(hourMinutes) * 60 + Number(seconds);
	return total > 0 && total <= maxRunSeconds ? total : 'invalid';
}

export function durationDigits(text: string): string {
	const digits = text.replace(/\D/g, '').replace(/^0+/, '').slice(0, 6);
	if (!digits) return '';
	const padded = digits.padStart(3, '0');
	if (padded.length <= 4) return `${Number(padded.slice(0, -2))}:${padded.slice(-2)}`;
	return `${Number(padded.slice(0, -4))}:${padded.slice(-4, -2)}:${padded.slice(-2)}`;
}

export function readRun(distance: string, time: string): RunLog | undefined | 'invalid' {
	const distanceMi = readDistance(distance);
	const seconds = readDuration(time);
	if (distanceMi === 'invalid' || seconds === 'invalid') return 'invalid';
	if (distanceMi === undefined && seconds === undefined) return undefined;
	return { ...(distanceMi === undefined ? {} : { distanceMi }), ...(seconds === undefined ? {} : { seconds }) };
}

// why: the run tests ask for their splits (DESIGN.md §1.10): the 400's first 200, every 400 of the mile, every whole mile of the 10k
const splitLabels: Record<string, string[]> = {
	'run-400m': ['First 200'],
	'mile-time-trial': ['Lap 1', 'Lap 2', 'Lap 3', 'Lap 4'],
	'run-10k': ['Mile 1', 'Mile 2', 'Mile 3', 'Mile 4', 'Mile 5', 'Mile 6']
};

export const splitsFor = (session: PlanSession): string[] => session.tests?.flatMap((test) => splitLabels[test] ?? []) ?? [];

const split = /^(\d{1,2}):([0-5]\d)$/;

export function readSplit(text: string): number | undefined | 'invalid' {
	const trimmed = text.trim();
	if (!trimmed) return undefined;
	const match = split.exec(trimmed);
	if (!match) return 'invalid';
	const total = Number(match[1]) * 60 + Number(match[2]);
	return total > 0 && total <= maxSplitSeconds ? total : 'invalid';
}

export function readSplits(texts: readonly string[]): Splits | undefined | 'invalid' {
	const splits = texts.map(readSplit);
	if (splits.includes('invalid')) return 'invalid';
	const times = splits.map((s) => (s === undefined || s === 'invalid' ? null : s));
	return times.some((s) => s !== null) ? times : undefined;
}

export const splitsText = (splits: Splits): string[] => splits.map((s) => (s === null ? '' : durationText(s)));

export interface IntervalSet {
	blockIndex: number;
	prescriptionIndex: number;
	rounds: number;
}

export const intervalSets = (session: PlanSession): IntervalSet[] =>
	session.blocks.flatMap((block, blockIndex) =>
		isRoutine(block) ? [] : block.prescriptions.flatMap((p, prescriptionIndex) => (p.kind === 'intervals' && timesRounds(p) ? [{ blockIndex, prescriptionIndex, rounds: p.rounds }] : []))
	);

export function readIntervalTimes(texts: readonly (readonly string[])[], sets: readonly IntervalSet[]): IntervalTimes[] | 'invalid' {
	const read = sets.map((_, i) => readSplits(texts[i] ?? []));
	if (read.includes('invalid')) return 'invalid';
	return sets.flatMap(({ blockIndex, prescriptionIndex }, i) => {
		const seconds = read[i];
		return seconds && seconds !== 'invalid' ? [{ blockIndex, prescriptionIndex, seconds }] : [];
	});
}

export const intervalTexts = (sets: readonly IntervalSet[], saved: readonly IntervalTimes[] = []): string[][] =>
	sets.map((set) => {
		const times = saved.find((t) => t.blockIndex === set.blockIndex && t.prescriptionIndex === set.prescriptionIndex);
		return Array.from({ length: set.rounds }, (_, r) => splitsText(times?.seconds ?? [])[r] ?? '');
	});

export interface StationGrid {
	blockIndex: number;
	prescriptionIndex: number;
	rounds: number;
	stations: string[];
}

// why: an interval workout of timed stations (Fight Gone Bad) is scored by the reps done at each station, so the log asks for them
export function stationGrid(session: PlanSession): StationGrid | undefined {
	for (const [blockIndex, block] of session.blocks.entries()) {
		if (isRoutine(block)) continue;
		for (const [prescriptionIndex, p] of block.prescriptions.entries()) {
			if (p.kind === 'intervals' && p.movements.every((m) => 'seconds' in m)) {
				const stations = p.movements.map((m) => movementLabels[m.movement][0]);
				return { blockIndex, prescriptionIndex, rounds: p.rounds, stations: stations.map((name) => name.charAt(0).toUpperCase() + name.slice(1)) };
			}
		}
	}
	return undefined;
}

const wholeReps = /^\d{1,3}$/;

export function readStationRep(text: string): number | undefined | 'invalid' {
	const trimmed = text.trim();
	if (!trimmed) return undefined;
	if (!wholeReps.test(trimmed)) return 'invalid';
	const value = Number(trimmed);
	return value <= maxStationReps ? value : 'invalid';
}

export function readStationReps(texts: readonly (readonly string[])[], grid: StationGrid): StationReps | undefined | 'invalid' {
	const reps = texts.map((round) => round.map(readStationRep));
	if (reps.some((round) => round.includes('invalid'))) return 'invalid';
	const counts = reps.map((round) => round.map((r) => (r === undefined || r === 'invalid' ? null : r)));
	if (!counts.some((round) => round.some((r) => r !== null))) return undefined;
	return { blockIndex: grid.blockIndex, prescriptionIndex: grid.prescriptionIndex, reps: counts };
}

export const emptyStationTexts = (grid: StationGrid | undefined): string[][] =>
	grid ? Array.from({ length: grid.rounds }, () => grid.stations.map(() => '')) : [];

export const stationTexts = (grid: StationGrid | undefined, saved: StationReps | undefined): string[][] =>
	emptyStationTexts(grid).map((round, r) => round.map((_, i) => String(saved?.reps[r]?.[i] ?? '')));
