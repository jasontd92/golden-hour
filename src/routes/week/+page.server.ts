import { loadOutline } from '#lib/server/coach.ts';
import { loadPlan } from '#lib/server/plan.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const plan = loadPlan();
	return { plan, outline: loadOutline(plan) };
};
