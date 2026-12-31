import type { MovementId } from './movements.ts';
import type { Prescription } from './plan.ts';

export type TimedPrescription = Extract<Prescription, { kind: 'amrap' | 'emom' | 'forTime' | 'intervals' | 'steady' }>;

export interface Phase {
	kind: 'work' | 'rest';
	seconds?: number;
	open?: true;
	movement?: MovementId;
	round?: number;
	rounds?: number;
	step?: number;
}

export interface TimerRun {
	startedAt: number;
	marks: number[];
	rounds?: number[];
}

export interface TimerState {
	index: number;
	phase: Phase | undefined;
	elapsed: number;
	left: number | undefined;
	finished: boolean;
	total: number;
}

export const leadSeconds = 10;

export const isTimed = (p: Prescription): p is TimedPrescription =>
	p.kind === 'amrap' || p.kind === 'emom' || p.kind === 'forTime' || p.kind === 'intervals' || p.kind === 'steady';

// why: stations done for a set time are scored by reps; any other interval workout is scored by how long each round took
export const timesRounds = (p: Prescription): boolean => p.kind === 'intervals' && p.movements.some((m) => !('seconds' in m));

export function timerPhases(p: TimedPrescription): Phase[] {
	switch (p.kind) {
		case 'amrap':
			return [{ kind: 'work', seconds: p.minutes * 60 }];
		case 'emom':
			return Array.from({ length: p.minutes }, (_, i) => ({ kind: 'work', seconds: 60, round: i + 1, rounds: p.minutes }));
		case 'forTime':
			return [{ kind: 'work', open: true, ...(p.timeCapMinutes === undefined ? {} : { seconds: p.timeCapMinutes * 60 }) }];
		// why: open, so stopping a steady effort early keeps the time that was done
		case 'steady':
			return [{ kind: 'work', open: true, seconds: p.minutes * 60, movement: p.movement }];
		case 'intervals':
			return Array.from({ length: p.rounds }, (_, r) => {
				const round = { round: r + 1, rounds: p.rounds };
				const work: Phase[] = p.movements.map((m, step) =>
					'seconds' in m ? { kind: 'work', seconds: m.seconds, movement: m.movement, step, ...round } : { kind: 'work', open: true, movement: m.movement, step, ...round }
				);
				const rest: Phase[] = r + 1 < p.rounds && p.restSeconds > 0 ? [{ kind: 'rest', seconds: p.restSeconds, ...round }] : [];
				return [...work, ...rest];
			}).flat();
	}
}

export function timerAt(phases: readonly Phase[], run: TimerRun, now: number): TimerState {
	let start = run.startedAt + leadSeconds * 1000;
	if (now < start) return { index: -1, phase: undefined, elapsed: 0, left: Math.ceil((start - now) / 1000), finished: false, total: 0 };
	let mark = 0;
	for (const [index, phase] of phases.entries()) {
		const capped = phase.seconds === undefined ? Infinity : start + phase.seconds * 1000;
		const tapped = phase.open ? (run.marks[mark++] ?? Infinity) : Infinity;
		const end = Math.min(capped, Math.max(tapped, start));
		if (now < end) {
			const elapsed = Math.floor((now - start) / 1000);
			const left = phase.seconds === undefined ? undefined : Math.ceil((capped - now) / 1000);
			return { index, phase, elapsed, left, finished: false, total: Math.floor((now - run.startedAt) / 1000) - leadSeconds };
		}
		start = end;
	}
	return { index: phases.length, phase: undefined, elapsed: 0, left: undefined, finished: true, total: Math.floor((start - run.startedAt) / 1000) - leadSeconds };
}

export type PhaseCue = 'work' | 'rest' | 'end' | 'mark';

// why: only a change between work and rest is named; the next minute of an EMOM or the next station is still work
export function phaseCue(from: TimerState, to: TimerState): PhaseCue | undefined {
	if (from.index === to.index) return undefined;
	if (to.finished) return 'end';
	if (to.phase?.kind === 'rest') return 'rest';
	return from.index === -1 || from.phase?.kind === 'rest' ? 'work' : 'mark';
}

// why: open, so a hold that breaks early keeps its time; a range is two phases, so the long beep sounds at its low end and again at its high end
export const holdPhases = (seconds: number, secondsTo?: number): Phase[] =>
	[seconds, ...(secondsTo === undefined ? [] : [secondsTo - seconds])].map((length) => ({ kind: 'work', open: true, seconds: length }));

export const restLeftSeconds = (endsAt: number, now: number) => Math.max(0, Math.ceil((endsAt - now) / 1000));

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// why: whole seconds passed, as the clock shows them; a rep's time is its work alone, from the end of the rest before it to the tap that ends it; a round still being worked has none yet
export function intervalSplits(phases: readonly Phase[], run: TimerRun, now: number): number[] {
	const splits: number[] = [];
	let start = run.startedAt + leadSeconds * 1000;
	let worked = 0;
	let mark = 0;
	for (const [i, phase] of phases.entries()) {
		const capped = phase.seconds === undefined ? Infinity : start + phase.seconds * 1000;
		const end = Math.min(capped, phase.open ? Math.max(run.marks[mark++] ?? Infinity, start) : Infinity);
		if (now < end) break;
		if (phase.kind === 'work') {
			worked += end - start;
			const next = phases[i + 1];
			if (next?.kind !== 'work' || next.round !== phase.round) {
				splits.push(Math.floor(worked / 1000));
				worked = 0;
			}
		}
		start = end;
	}
	return splits;
}

// why: an AMRAP, and a for-time workout of more than one round, is paced by rounds: the athlete taps each one done
export const countsRounds = (p: TimedPrescription): boolean => p.kind === 'amrap' || (p.kind === 'forTime' && p.rounds > 1);

// why: each round's time, from the end of the get-ready count (or the round before) to its tap
export function roundSplits(run: TimerRun): number[] {
	let from = run.startedAt + leadSeconds * 1000;
	return (run.rounds ?? []).map((at) => {
		const split = Math.max(0, Math.round((at - from) / 1000));
		from = at;
		return split;
	});
}
