import type { TimedPrescription } from '#lib/domain/interval-timer.ts';
import type { MovementId } from '#lib/domain/movements.ts';
import type { MovementWork } from '#lib/domain/plan.ts';
import { movementLabels } from './movement-labels.ts';

// why: Today's block lines and the Session step's whiteboard write a workout the same way
const label = (movement: MovementId, count: number) => movementLabels[movement][count === 1 ? 0 : 1];

const metersPerMile = 1609.344;

export function distance(meters: number): string {
	const miles = Math.round(meters / metersPerMile);
	if (miles >= 1 && Math.abs(miles * metersPerMile - meters) < 1) return `${miles} mi`;
	const parts = Math.round((meters / metersPerMile) * 20) / 20;
	if (parts > 0 && Math.abs(parts * metersPerMile - meters) < 0.01) return `${parts} mi`;
	return meters >= 1000 && meters % 1000 === 0 ? `${meters / 1000} km` : `${meters} m`;
}

export const duration = (seconds: number) => (seconds >= 60 && seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} s`);

export function movementLine(work: MovementWork): string {
	// why: the variant the coach wrote is on the line itself, not only in a note under it
	const from = work.hang ? 'hang ' : '';
	const name = from + movementLabels[work.movement][0];
	const amount =
		'reps' in work
			? `${work.reps} ${from}${label(work.movement, work.reps)}`
			: 'meters' in work
				? `${distance(work.meters)} ${name}`
				: 'calories' in work
					? `${work.calories} cal ${name}`
					: `${duration(work.seconds)} ${name}`;
	const load = work.load === undefined ? '' : `, ${work.load} lb`;
	const height = work.heightInches === undefined ? '' : `, ${work.heightInches}"`;
	return amount + load + height;
}

export const workoutLines = (p: TimedPrescription): string[] =>
	p.kind === 'steady' ? [`${p.minutes} min ${movementLabels[p.movement][0]}`] : p.movements.map(movementLine);

export function schemeHeader(p: TimedPrescription): string | undefined {
	switch (p.kind) {
		case 'amrap':
			return `AMRAP ${p.minutes}`;
		case 'emom':
			return `EMOM ${p.minutes}`;
		case 'forTime': {
			const scheme = p.rounds === 1 ? 'For time' : `${p.rounds} rounds for time`;
			return p.timeCapMinutes === undefined ? scheme : `${scheme} · ${p.timeCapMinutes} min cap`;
		}
		case 'steady':
			return undefined;
		case 'intervals':
			if (p.restSeconds === 0) return p.rounds === 1 ? undefined : `${p.rounds} rounds`;
			return `${p.rounds} rounds · ${duration(p.restSeconds)} rest`;
	}
}
