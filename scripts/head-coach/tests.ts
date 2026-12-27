import { addDays } from '#lib/domain/calendar.ts';
import { canDo, type LocationCalendar } from '#lib/domain/locations.ts';
import type { MovementId } from '#lib/domain/movements.ts';
import type { Location, PlanSession, Prescription } from '#lib/domain/plan.ts';
import type { Day, PlannedTest } from './context.ts';

type TestWork =
	| { form: 'max' | 'maxHold'; movements: [MovementId] }
	| { form: 'distance'; movements: [MovementId]; meters: number }
	| { form: 'forTime'; movements: MovementId[]; repsEach?: number }
	| { form: 'stations' | 'singles'; movements: MovementId[] };

const mile = 1609.344;

// why: the form that makes a test itself and not training with the same movements. Fight Gone Bad leaves out the wall ball, which home replaces with a light thruster
export const testWork: Readonly<Record<string, TestWork>> = {
	'crossfit-total': { form: 'singles', movements: ['back_squat', 'shoulder_press', 'deadlift'] },
	'strict-pullups-max': { form: 'max', movements: ['pull_up'] },
	'max-l-sit': { form: 'maxHold', movements: ['l_sit'] },
	'max-ring-dips': { form: 'max', movements: ['dip'] },
	'max-hspu': { form: 'max', movements: ['hspu'] },
	'run-400m': { form: 'distance', movements: ['run'], meters: 400 },
	'mile-time-trial': { form: 'distance', movements: ['run'], meters: mile },
	'run-10k': { form: 'distance', movements: ['run'], meters: 10_000 },
	'assault-bike-2mi': { form: 'distance', movements: ['bike'], meters: 2 * mile },
	'row-5k': { form: 'distance', movements: ['row'], meters: 5000 },
	grace: { form: 'forTime', movements: ['clean_and_jerk'], repsEach: 30 },
	fran: { form: 'forTime', movements: ['thruster', 'pull_up'], repsEach: 45 },
	diane: { form: 'forTime', movements: ['deadlift', 'hspu'], repsEach: 45 },
	'fight-gone-bad': { form: 'stations', movements: ['sdhp', 'box_jump', 'push_press'] },
	'most-improved-wod-3-cardio': { form: 'forTime', movements: ['row', 'sit_up', 'run', 'push_up'] }
};

const holds = (work: TestWork, session: PlanSession): boolean => {
	const all: Prescription[] = session.blocks.flatMap((b) => b.prescriptions);
	const [first] = work.movements;
	switch (work.form) {
		case 'max':
			return all.some((p) => p.kind === 'maxReps' && p.movement === first);
		case 'maxHold':
			return all.some((p) => p.kind === 'holdSets' && p.movement === first && p.sets === 1);
		case 'singles':
			// why: the app totals only singles logged from fixedSets (logged-results.ts)
			return work.movements.every((m) => all.some((p) => p.kind === 'fixedSets' && p.movement === m && p.reps === 1));
		case 'distance':
			// why: 1% lets a mile be written as 1,600 or 1,610 m
			return all.some((p) => p.kind === 'forTime' && p.rounds === 1 && p.movements.length === 1 && p.movements.every((m) => m.movement === first && 'meters' in m && Math.abs(m.meters - work.meters) <= work.meters / 100));
		case 'forTime':
			return all.some((p) => {
				if (p.kind !== 'forTime') return false;
				const reps = (movement: MovementId) => p.rounds * p.movements.reduce((sum, m) => sum + (m.movement === movement && 'reps' in m ? m.reps : 0), 0);
				return work.movements.every((movement) => (work.repsEach === undefined ? p.movements.some((m) => m.movement === movement) : reps(movement) === work.repsEach));
			});
		case 'stations':
			return all.some((p) => 'movements' in p && work.movements.every((movement) => p.movements.some((m) => m.movement === movement)));
	}
};

const needs = (work: TestWork): string => {
	const names = work.movements.join(', ');
	switch (work.form) {
		case 'max':
			return `${names} as maxReps`;
		case 'maxHold':
			return `${names} as holdSets with sets 1, seconds set to the target`;
		case 'singles':
			return `${names}, each with fixedSets of 1 rep`;
		case 'distance':
			return `${names}, ${Math.round(work.meters)} m alone in one forTime with rounds 1`;
		case 'forTime':
			return `${names} together in one forTime${work.repsEach === undefined ? '' : `, ${work.repsEach} reps of each in all`}`;
		case 'stations':
			return `${names} together in one intervals prescription`;
	}
};

export const testNeeds = (id: string) => {
	const work = testWork[id];
	return work && needs(work);
};

// why: the app scores and charts a session by its test ids, so an id without the test's work would file an easy run as a benchmark
export const testLabelProblems = (sessions: readonly PlanSession[]): string[] =>
	sessions.flatMap((s) =>
		(s.tests ?? []).flatMap((id) => {
			const work = testWork[id];
			// why: the app knows a benchmark only by these ids; a check the coach names itself would be scored as nothing
			if (!work) return [`${s.date} ${s.title}: "tests" names "${id}", which is not a benchmark the app knows; leave it out and say what the session is in its title`];
			return !holds(work, s) ? [`${s.date} ${s.title}: "tests" names "${id}", but the session does not prescribe it (${needs(work)}); prescribe the test there or move the id to the session that does`] : [];
		})
	);

const canHold = (id: string, place: Location) => (testWork[id]?.movements ?? []).every((movement) => canDo(movement, place));

// why: a test no open day can hold has no honest answer; demanding it refuses every week that says so and accepts one that fakes it
export function splitTests(tests: readonly PlannedTest[], openDays: readonly Day[]): { held: PlannedTest[]; unheld: PlannedTest[] } {
	const places = [...new Set(openDays.flatMap((d) => d.options))];
	const keep = (wanted: boolean) => tests.map((t) => ({ ...t, ids: t.ids.filter((id) => places.some((place) => canHold(id, place)) === wanted) })).filter((t) => t.ids.length > 0);
	return { held: keep(true), unheld: keep(false) };
}

// why: a day the athlete set nothing for reads as home, but the block plan tests at the rec center what home cannot hold; that week's unset days offer both, so the test still has a day if its own is taken. A place the athlete set always stands; a day they set to home is only in setDates, because the calendar leaves it out
export function withTestPlaces(calendar: LocationCalendar, week: readonly PlanSession[], monday: string, setDates: readonly string[]): LocationCalendar {
	const place = week.find((s) => s.location !== 'home' && s.tests?.some((id) => !canHold(id, 'home') && canHold(id, s.location)))?.location;
	if (!place) return calendar;
	const open = [0, 1, 2, 3, 4, 5].map((n) => addDays(monday, n)).filter((date) => calendar[date] === undefined && !setDates.includes(date));
	return { ...calendar, ...Object.fromEntries(open.map((date) => [date, ['home', place] satisfies Location[]])) };
}
