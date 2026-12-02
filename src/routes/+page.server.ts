import { featureFlag } from '#lib/server/flags.ts';
import { planLastScores } from '#lib/server/last-scores.ts';
import { loadPlan } from '#lib/server/plan.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ plan: loadPlan(), startEnabled: featureFlag('today', 'start'), lastScores: planLastScores() });
