import { error } from '@sveltejs/kit';
import { localIsoDate, mondayOf } from '#lib/domain/calendar.ts';
import { benchmarkDetail } from '#lib/domain/progress-detail.ts';
import { benchmarkWorkouts } from '#lib/domain/progress.ts';
import { results, workouts } from '#lib/server/history-data.ts';
import { evolutionContext } from '#lib/domain/progress-evolution.ts';
import { loadPlan } from '#lib/server/plan.ts';
import type { EntryGenerator, PageServerLoad } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () => benchmarkWorkouts(workouts, results).map(({ id }) => ({ id }));

export const load: PageServerLoad = ({ params }) => {
	const workout = workouts.find((w) => w.id === params.id);
	if (!workout) error(404, 'No such benchmark');
	const plan = loadPlan();
	const firstMonday = mondayOf(plan[0]?.date ?? localIsoDate(Date.now()));
	const detail = benchmarkDetail(workout, results, firstMonday);
	return { detail, evolution: evolutionContext(plan, detail, firstMonday) };
};
