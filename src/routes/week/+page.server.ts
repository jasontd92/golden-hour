import { loadPlan } from '#lib/server/plan.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ plan: loadPlan() });
