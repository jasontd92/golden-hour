import type { MovementId } from './movements.ts';
import type { Prescription } from './plan.ts';

export type TimedPrescription = Extract<Prescription, { kind: 'amrap' | 'emom' | 'forTime' | 'intervals' }>;

export interface Phase {
	kind: 'work' | 'rest';
	seconds?: number;
	open?: true;
	movement?: MovementId;
	round?: number;
	rounds?: number;
}

export interface TimerRun {
	startedAt: number;
	marks: number[];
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
	p.kind === 'amrap' || p.kind === 'emom' || p.kind === 'forTime' || p.kind === 'intervals';

export function timerPhases(p: TimedPrescription): Phase[] {
	switch (p.kind) {
		case 'amrap':
			return [{ kind: 'work', seconds: p.minutes * 60 }];
		case 'emom':
			return Array.from({ length: p.minutes }, (_, i) => ({ kind: 'work', seconds: 60, round: i + 1, rounds: p.minutes }));
		case 'forTime':
			return [{ kind: 'work', open: true, ...(p.timeCapMinutes === undefined ? {} : { seconds: p.timeCapMinutes * 60 }) }];
		case 'intervals':
			return Array.from({ length: p.rounds }, (_, r) => {
				const round = { round: r + 1, rounds: p.rounds };
				const work: Phase[] = p.movements.map((m) =>
					'seconds' in m ? { kind: 'work', seconds: m.seconds, movement: m.movement, ...round } : { kind: 'work', open: true, movement: m.movement, ...round }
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

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
