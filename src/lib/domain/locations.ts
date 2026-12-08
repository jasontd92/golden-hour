import { z } from 'zod';
import { movementIds, type MovementId } from './movements.ts';
import { Location, type PlanSession, type Prescription } from './plan.ts';

export interface Equipment {
	name: string;
	summary: string;
	movements: ReadonlySet<MovementId>;
	sometimes: ReadonlySet<MovementId>;
	barbell: boolean;
	maxLoadLb?: number;
}

const bodyweight: MovementId[] = ['air_squat', 'lunge', 'pistol', 'burpee', 'push_up', 'sit_up', 'v_up', 'plank'];
const dumbbell: MovementId[] = [
	'db_snatch',
	'devils_press',
	'thruster',
	'push_press',
	'shoulder_press',
	'bench_press',
	'weighted_row',
	'turkish_getup',
	'farmers_carry',
	'l_sit'
];
const all = (excluded: MovementId[]) => new Set(movementIds.filter((m) => !excluded.includes(m)));

export const equipment: Record<Location, Equipment> = {
	home: {
		name: 'Home',
		summary: 'Barbell and rack, dumbbells to 80 lb, rings, box, vest, assault bike, treadmill. No flat bench (floor press instead), rower, kettlebells or overhead room.',
		movements: all(['row', 'ski', 'kb_swing', 'wall_ball', 'sled', 'sandbag', 'double_under', 'muscle_up', 'rope_climb']),
		sometimes: new Set(),
		barbell: true
	},
	rec: {
		name: 'Rec center',
		summary: 'Full gym with rowers and an indoor track.',
		movements: all(['sled', 'ski']),
		sometimes: new Set(['ski', 'sled']),
		barbell: true
	},
	globo: {
		name: 'Globo gym',
		summary: 'Commercial gym: squat racks, barbells, dumbbells, benches, cardio machines, a pull-up station. Rarely a CrossFit area.',
		movements: new Set<MovementId>([
			'back_squat',
			'front_squat',
			'deadlift',
			'shoulder_press',
			'push_press',
			'bench_press',
			'jerk',
			'power_clean',
			'clean_and_jerk',
			'thruster',
			'weighted_row',
			'pull_up',
			'chest_to_bar',
			'dip',
			'toes_to_bar',
			'knees_to_elbow',
			'run',
			'bike',
			...dumbbell,
			...bodyweight
		]),
		sometimes: new Set(['row', 'kb_swing', 'box_jump', 'wall_ball', 'ski', 'rope_climb']),
		barbell: true
	},
	hotel: {
		name: 'Hotel gym',
		summary: 'Light to moderate dumbbells (to 50 lb), a bench and a treadmill. Sometimes a pull-up bar.',
		movements: new Set<MovementId>(['run', ...dumbbell, ...bodyweight]),
		sometimes: new Set(['pull_up', 'chest_to_bar', 'toes_to_bar', 'knees_to_elbow', 'bike']),
		barbell: false,
		maxLoadLb: 50
	},
	outdoor: {
		name: 'Running paths',
		summary: 'Roads, paths or trails. No equipment.',
		movements: new Set<MovementId>(['run', ...bodyweight]),
		sometimes: new Set(),
		barbell: false,
		maxLoadLb: 0
	}
};

const barbellOnly: ReadonlySet<MovementId> = new Set([
	'back_squat',
	'front_squat',
	'overhead_squat',
	'deadlift',
	'squat_clean',
	'power_clean',
	'clean_and_jerk',
	'jerk',
	'squat_snatch',
	'power_snatch',
	'sdhp'
]);

const loadedWork = (p: Prescription): { movement: MovementId; load?: number }[] => {
	switch (p.kind) {
		case 'percentSets':
			return [{ movement: p.lift, load: p.trainingMax }];
		case 'fixedSets':
			return [{ movement: p.movement, ...(p.load === undefined ? {} : { load: p.load }) }];
		case 'maxReps':
		case 'steady':
			return [{ movement: p.movement }];
		case 'amrap':
		case 'forTime':
		case 'emom':
		case 'intervals':
			return p.movements.map((m) => ({ movement: m.movement, ...(m.load === undefined ? {} : { load: m.load }) }));
		case 'freeText':
			return [];
	}
};

export function equipmentProblems(session: PlanSession): string[] {
	const place = equipment[session.location];
	return session.blocks.flatMap((block) =>
		block.prescriptions.flatMap((p) =>
			loadedWork(p).flatMap(({ movement, load }) => {
				const where = `${session.date} ${block.name}`;
				if (!place.movements.has(movement)) return [`${where}: ${movement} is not available at ${place.name}.`];
				if (p.kind === 'percentSets' && !place.barbell) return [`${where}: ${place.name} has no barbell.`];
				if (!place.barbell && barbellOnly.has(movement)) return [`${where}: ${movement} needs a barbell.`];
				if (place.maxLoadLb !== undefined && load !== undefined && load > place.maxLoadLb)
					return [`${where}: ${load} lb is over the ${place.maxLoadLb} lb available at ${place.name}.`];
				return [];
			})
		)
	);
}

export const LocationChoice = z.union([Location, z.array(Location).min(2)]);
export type LocationChoice = z.infer<typeof LocationChoice>;

export const LocationCalendar = z.record(z.iso.date(), LocationChoice);
export type LocationCalendar = z.infer<typeof LocationCalendar>;

export const optionsFor = (calendar: LocationCalendar, date: string): Location[] => {
	const choice = calendar[date] ?? 'home';
	return typeof choice === 'string' ? [choice] : choice;
};

export function calendarProblems(sessions: PlanSession[], calendar: LocationCalendar): string[] {
	return sessions.flatMap((s) => {
		const options = optionsFor(calendar, s.date);
		return options.includes(s.location) ? [] : [`${s.date}: planned at ${s.location}, but the calendar allows ${options.join(' or ')}.`];
	});
}
