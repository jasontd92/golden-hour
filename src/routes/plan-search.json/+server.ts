import { json } from '@sveltejs/kit';
import { planEntries } from '#lib/domain/plan-entries.ts';
import { loadPlan } from '#lib/server/plan.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

export const GET: RequestHandler = () => json(planEntries(loadPlan()));
