import { outlinedWeeks, type OutlinedWeek } from '#lib/domain/coach-outline.ts';
import { coachUpdates, type CoachUpdate, type DecisionRecord, type WeekChange } from '#lib/domain/coach-updates.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';

const logFiles = import.meta.glob<string>('/head-coach/decisions.jsonl', { eager: true, query: '?raw', import: 'default' });
const changeFiles = import.meta.glob<unknown>('/head-coach/changes/*.json', { eager: true, import: 'default' });
const coachFiles = import.meta.glob<unknown>('/head-coach/weeks/week-*.json', { eager: true, import: 'default' });

export const parseDecisions = (text: string): DecisionRecord[] =>
	text
		.split('\n')
		.filter((line) => line.trim())
		.map((line) => JSON.parse(line) as DecisionRecord);

const parseChanges = (files: Record<string, unknown>): Record<string, WeekChange> =>
	Object.fromEntries(
		Object.entries(files).map(([file, json]) => {
			const { before, after } = json as { before: unknown; after: unknown };
			return [file.split('/').at(-1)?.replace(/\.json$/, '') ?? file, { before: PlanWeek.parse(before), after: PlanWeek.parse(after) }];
		})
	);

// why: the tick commits its decisions and their weeks before and after to main, so every deploy carries the coach's updates up to that tick
export function loadCoachUpdates(logs: Record<string, string> = logFiles, changes: Record<string, unknown> = changeFiles): CoachUpdate[] {
	return coachUpdates(Object.values(logs).flatMap(parseDecisions), parseChanges(changes));
}

export function coachWeeks(files: Record<string, unknown> = coachFiles): number[] {
	return Object.values(files).flatMap((json) => {
		const week = PlanWeek.parse(json)[0]?.week;
		return week === undefined ? [] : [week];
	});
}

export const loadOutline = (plan: readonly PlanSession[]): OutlinedWeek[] => outlinedWeeks(loadCoachUpdates(), plan, coachWeeks());
