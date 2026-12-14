import { json } from '@sveltejs/kit';
import { progressInputs } from '#lib/domain/progress-inputs.ts';
import { lifts, results, workouts } from '#lib/server/history-data.ts';
import { loadPlan } from '#lib/server/plan.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

export const GET: RequestHandler = () => json(progressInputs(loadPlan(), { workouts, results, lifts }));
