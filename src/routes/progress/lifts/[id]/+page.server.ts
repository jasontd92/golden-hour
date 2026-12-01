import { error } from '@sveltejs/kit';
import { localIsoDate, mondayOf } from '#lib/domain/calendar.ts';
import { liftDetail } from '#lib/domain/progress-detail.ts';
import { liftRows } from '#lib/domain/progress.ts';
import { lifts } from '#lib/server/history-data.ts';
import { loadPlan } from '#lib/server/plan.ts';
import type { EntryGenerator, PageServerLoad } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () => liftRows(lifts).map(({ id }) => ({ id }));

export const load: PageServerLoad = ({ params }) => {
	const evidence = lifts[params.id];
	if (!evidence) error(404, 'No such lift');
	return { detail: liftDetail(params.id, evidence, mondayOf(loadPlan()[0]?.date ?? localIsoDate(Date.now()))) };
};
