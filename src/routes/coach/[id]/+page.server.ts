import { error } from '@sveltejs/kit';
import { loadCoachUpdates } from '#lib/server/coach.ts';
import { loadPlan } from '#lib/server/plan.ts';
import type { EntryGenerator, PageServerLoad } from './$types';

// why: before the coach's first decision there is no update to prerender, and a route with prerender = true and no pages fails the build
export const prerender = 'auto';

export const entries: EntryGenerator = () => loadCoachUpdates().map(({ id }) => ({ id }));

export const load: PageServerLoad = ({ params }) => {
	const update = loadCoachUpdates().find((u) => u.id === params.id);
	if (!update) error(404, 'No such coach update');
	return { update, firstDate: loadPlan()[0]?.date ?? '' };
};
