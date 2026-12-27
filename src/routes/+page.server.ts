import { mondayOf } from '#lib/domain/calendar.ts';
import { updateTitle } from '#lib/domain/coach-updates.ts';
import { loadCoachUpdates, loadOutline } from '#lib/server/coach.ts';
import { featureFlag } from '#lib/server/flags.ts';
import { planLastScores } from '#lib/server/last-scores.ts';
import { loadPlan } from '#lib/server/plan.ts';
import type { PageServerLoad } from './$types';

// why: Today carries only the newest coach update's summary, not the whole feed
const latestCoachUpdate = (firstDate: string) => {
	const latest = loadCoachUpdates()[0];
	return latest && { id: latest.id, at: latest.at, today: latest.today, title: updateTitle(latest, mondayOf(firstDate)), signals: latest.signals };
};

export const load: PageServerLoad = () => {
	const plan = loadPlan();
	return { plan, outline: loadOutline(plan), startEnabled: featureFlag('today', 'start'), lastScores: planLastScores(), coachUpdate: latestCoachUpdate(plan[0]?.date ?? '') };
};
export const prerender = true;
