import { json } from '@sveltejs/kit';
import { localIsoDate, mondayOf } from '#lib/domain/calendar.ts';
import { historyEntries } from '#lib/domain/history-entries.ts';
import { lifts, results, workouts } from '#lib/server/history-data.ts';
import { loadPlan } from '#lib/server/plan.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

export const GET: RequestHandler = () =>
	json(historyEntries(workouts, results, lifts, mondayOf(loadPlan()[0]?.date ?? localIsoDate(Date.now()))));
