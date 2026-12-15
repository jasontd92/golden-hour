import type { MovementWork, Prescription } from '#lib/domain/plan.ts';
import { evaluate, type Variables } from './plan-formula.ts';

export interface Structured {
	piece: RegExp;
	name: string;
	minutes: number;
	work: Prescription[];
	notes?: string;
	keepText?: boolean;
	hard?: true;
}

const meters = (miles: number) => miles * 1609.344;
const bike = (miles: number): MovementWork => ({ movement: 'bike', meters: meters(miles) });
const run = (miles: number): MovementWork => ({ movement: 'run', meters: meters(miles) });
const reps = (movement: MovementWork['movement'], count: number, load?: number): MovementWork => ({
	movement,
	reps: count,
	...(load === undefined ? {} : { load })
});
const forTime = (movements: MovementWork[], rounds = 1, timeCapMinutes?: number): Prescription => ({
	kind: 'forTime',
	rounds,
	...(timeCapMinutes === undefined ? {} : { timeCapMinutes }),
	movements
});
const amrap = (minutes: number, movements: MovementWork[]): Prescription => ({ kind: 'amrap', minutes, movements });
const emom = (minutes: number, movements: MovementWork[]): Prescription => ({ kind: 'emom', minutes, movements });
const text = (value: string): Prescription => ({ kind: 'freeText', text: value });
const descending = (scheme: number[], a: MovementWork, b: MovementWork) =>
	scheme.flatMap((n) => [{ ...a, reps: n } as MovementWork, { ...b, reps: n } as MovementWork]);

const metcon = /^Metcon|^Skill practice/;
const grace = (): Pick<Structured, 'piece' | 'name' | 'minutes' | 'work'> => ({
	piece: /^Grace/,
	name: 'Grace',
	minutes: 10,
	work: [forTime([reps('clean_and_jerk', 30, 135)], 1, 10)]
});
const fran = (notes: string): Structured => ({
	piece: /^Fran/,
	name: 'Fran',
	minutes: 10,
	notes,
	work: [forTime(descending([21, 15, 9], reps('thruster', 1, 95), reps('pull_up', 1)), 1, 10)]
});

export function structuredWork(v: Variables): Record<string, Structured[]> {
	const pullUps = (share: number) => reps('pull_up', evaluate(`FLOOR(${share}*PU,1)`, v) ?? 1);
	const clean = (share: number) => evaluate(`MROUND(${share}*CJ,5)`, v);
	const cleanNote = (share: number, extra: string) =>
		[extra, clean(share) === undefined ? `barbell at ${Math.round(share * 100)}% of your Week 1 clean and jerk` : '']
			.filter(Boolean)
			.join(' · ');
	const dips = reps('dip', 1);
	const pacing = `Runs at 10k pace · strict pull-ups · dumbbells 35 lb each`;
	return {
		'1-fri': [
			{ piece: metcon, name: 'Metcon', minutes: 9, notes: 'Strict pull-ups · 3 min cap per round · 35s: 35 lb each', work: [forTime([bike(0.25), reps('push_press', 8, 35), pullUps(0.4)], 3)] }
		],
		'2-mon': [fran('Log the pull-up style · 95 lb is Rx')],
		'2-tue': [{ piece: /^Skill/, name: 'Handstand push-up max', minutes: 8, work: [{ kind: 'maxReps', movement: 'hspu' }, { kind: 'fixedSets', movement: 'pull_up', sets: 3, reps: evaluate('FLOOR(0.4*PU,1)', v) ?? 1 }], notes: 'One strict handstand push-up set, then strict pull-ups' }],
		'2-thu': [{ piece: /^Skill/, name: 'Ring dip and L-sit max', minutes: 10, work: [{ kind: 'maxReps', movement: 'dip' }, text('One max L-sit hold on the floor: log the seconds')], notes: 'One attempt each, 3 min rest between' }],
		'2-fri': [
			{ piece: metcon, name: 'Metcon', minutes: 10, notes: 'Hand-release push-ups · ab-mat sit-ups', work: [amrap(10, [reps('push_up', 8), reps('sit_up', 12), bike(0.2)])] }
		],
		'3-mon': [
			{ piece: metcon, name: 'Long metcon', minutes: 20, notes: cleanNote(0.5, 'Hang power cleans · strict pull-ups'), work: [amrap(20, [bike(0.3), { ...reps('power_clean', 6, clean(0.5)), hang: true }, pullUps(0.3)])] }
		],
		'3-fri': [
			{ piece: metcon, name: 'Pacing metcon', minutes: 11, notes: pacing, work: [forTime([run(0.15), pullUps(0.5), reps('push_press', 10, 35)], 3)] }
		],
		'4-mon': [
			{ piece: metcon, name: 'Metcon', minutes: 8, notes: cleanNote(0.5, 'Shoulder-to-overhead any style'), work: [forTime([reps('push_press', 9, clean(0.5)), reps('toes_to_bar', 9)], 3, 8)] }
		],
		'4-wed': [{ piece: /^Run/, name: 'Mile test', minutes: 32, keepText: true, work: [forTime([{ movement: 'run', meters: 1609.344 }])] }],
		'5-mon': [
			{ piece: metcon, name: 'Metcon', minutes: 8, notes: cleanNote(0.55, 'Ring dips; push-ups if your ring dip max is under 9'), work: [forTime(descending([12, 9, 6], reps('power_clean', 1, clean(0.55)), dips), 1, 8)] }
		],
		'6-mon': [
			{
				piece: metcon,
				name: 'EMOM, then 3 rounds',
				minutes: 18,
				notes: cleanNote(0.6, 'Power clean and jerk, 2 min rest, then the rounds'),
				work: [emom(8, [reps('clean_and_jerk', 3, clean(0.6))]), forTime([reps('toes_to_bar', 10), bike(0.2)], 3, 6)]
			}
		],
		'6-fri': [
			{ piece: /^Diane/, name: 'Diane', minutes: 12, notes: 'Log the handstand push-up style', work: [forTime(descending([21, 15, 9], reps('deadlift', 1, 225), reps('hspu', 1)), 1, 12)] }
		],
		'7-mon': [
			{ piece: metcon, name: 'Long metcon', minutes: 20, notes: 'Ab-mat sit-ups · dumbbell hang power cleans, 35 lb each', work: [amrap(20, [bike(0.3), reps('sit_up', 12), { ...reps('power_clean', 8, 35), hang: true }])] }
		],
		'7-fri': [
			{ piece: metcon, name: 'Metcon', minutes: 8, notes: 'Dumbbells 35 lb each', work: [forTime([reps('burpee', 8), reps('push_press', 8, 35), bike(0.15)], 3, 8)] }
		],
		'8-mon': [
			{ piece: metcon, name: 'Barbell practice', minutes: 10, notes: cleanNote(0.5, 'Power clean and jerk, not for time'), work: [emom(8, [reps('clean_and_jerk', 2, clean(0.5))]), text('Then 4 x 20 s handstand wall hold')] }
		],
		'8-wed': [{ piece: /^Run/, name: '400 test', minutes: 39, keepText: true, work: [forTime([{ movement: 'run', meters: 400 }])] }],
		'8-fri': [{ piece: /^Row/, name: 'Row 5k', minutes: 25, notes: 'Even splits', work: [forTime([{ movement: 'row', meters: 5000 }])] }],
		'9-mon': [{ ...grace(), notes: '3 reps every 30 s from the start' }],
		'9-fri': [
			{ piece: metcon, name: 'Pacing metcon', minutes: 14, notes: pacing, work: [forTime([run(0.15), pullUps(0.35), reps('push_press', 8, 35)], 5)] }
		],
		'10-mon': [
			{
				piece: /^Most Improved/,
				name: 'Most Improved WOD #3',
				minutes: 24,
				notes: 'Ab-mat sit-ups · hand-release push-ups',
				work: [forTime([{ movement: 'row', meters: 500 }, reps('sit_up', 25), { movement: 'run', meters: 400 }, reps('push_up', 15)], 4)]
			}
		],
		'10-fri': [
			{ piece: metcon, name: 'Metcon', minutes: 8, notes: 'Ring dips, or 10 push-ups', work: [forTime([bike(0.2), reps('dip', 6), reps('toes_to_bar', 8)], 4, 8)] }
		],
		'11-mon': [
			{
				piece: /^Fight/,
				name: 'Fight Gone Bad',
				minutes: 18,
				notes: 'Most reps · dumbbell thrusters, 25 lb each',
				work: [
					{
						kind: 'intervals',
						rounds: 3,
						restSeconds: 60,
						movements: [
							{ movement: 'thruster', seconds: 60, load: 25 },
							{ movement: 'sdhp', seconds: 60, load: 75 },
							{ movement: 'box_jump', seconds: 60, heightInches: 20 },
							{ movement: 'push_press', seconds: 60, load: 75 },
							{ movement: 'burpee', seconds: 60 }
						]
					}
				]
			}
		],
		'11-fri': [fran('Same pull-up style and load as Week 2')],
		'12-mon': [{ piece: /^Pull-ups/, name: 'Pull-up max', minutes: 12, notes: 'Strict, 10 min after the total', work: [{ kind: 'maxReps', movement: 'pull_up' }] }],
		'12-sat': [{ piece: /^Run/, name: '10k', minutes: 80, keepText: true, work: [forTime([{ movement: 'run', meters: 10000 }])] }],
		'13-mon': [{ piece: /^Bike/, name: 'Bike 2 mi', minutes: 8, notes: 'Full gas, even halves', work: [forTime([bike(2)])] }],
		'13-tue': [{ piece: /^Skill/, name: 'Skill tests', minutes: 25, notes: 'One attempt each, 3 min rest between', work: [{ kind: 'maxReps', movement: 'hspu' }, { kind: 'maxReps', movement: 'dip' }, text('One max L-sit hold on the floor: log the seconds')] }],
		'13-thu': [{ piece: /^Run/, name: 'Mile test', minutes: 28, keepText: true, work: [forTime([{ movement: 'run', meters: 1609.344 }])] }],
		'13-sat': [
			{ piece: /^Run/, name: '400 test', minutes: 35, keepText: true, hard: true, work: [forTime([{ movement: 'run', meters: 400 }])] },
			{ ...grace(), notes: "10-15 min after the 400, November's order" }
		]
	};
}

export const sessionTests: Record<string, { label: string; tests: string[] }> = {
	'2-mon': { label: 'Fran', tests: ['fran'] },
	'2-tue': { label: 'HSPU max', tests: ['max-hspu'] },
	'2-thu': { label: 'Dip + L-sit max', tests: ['max-ring-dips', 'max-l-sit'] },
	'4-wed': { label: 'Mile', tests: ['mile-time-trial'] },
	'6-fri': { label: 'Diane', tests: ['diane'] },
	'8-wed': { label: '400', tests: ['run-400m'] },
	'8-fri': { label: 'Row 5k', tests: ['row-5k'] },
	'9-mon': { label: 'Grace', tests: ['grace'] },
	'10-mon': { label: 'WOD #3', tests: ['most-improved-wod-3-cardio'] },
	'11-mon': { label: 'Fight Gone Bad', tests: ['fight-gone-bad'] },
	'11-fri': { label: 'Fran', tests: ['fran'] },
	'12-mon': { label: 'CrossFit Total', tests: ['crossfit-total', 'strict-pullups-max'] },
	'12-sat': { label: '10k', tests: ['run-10k'] },
	'13-mon': { label: 'Bike 2 mi', tests: ['assault-bike-2mi'] },
	'13-tue': { label: 'Skill maxes', tests: ['max-hspu', 'max-ring-dips', 'max-l-sit'] },
	'13-thu': { label: 'Mile', tests: ['mile-time-trial'] },
	'13-sat': { label: '400 + Grace', tests: ['run-400m', 'grace'] }
};
