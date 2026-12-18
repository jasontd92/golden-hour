import { coachWeeks, loadCoachUpdates } from '#lib/server/coach.ts';
import { loadPlan } from '#lib/server/plan.ts';
import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = () => {
	const plan = loadPlan();
	return { updates: loadCoachUpdates(), coachWeeks: coachWeeks(), firstDate: plan[0]?.date ?? '' };
};
