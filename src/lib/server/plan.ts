import { z } from 'zod';
import { PlanWeek, restProblems, type PlanSession } from '#lib/domain/plan.ts';
import { planSessions } from '#lib/domain/schedule.ts';

const planFiles = import.meta.glob<unknown>('/plan/week-*.json', { eager: true, import: 'default' });
const coachFiles = import.meta.glob<unknown>('/head-coach/weeks/week-*.json', { eager: true, import: 'default' });

const parseWeeks = (files: Record<string, unknown>) =>
	Object.entries(files).map(([file, json]) => {
		const parsed = PlanWeek.safeParse(json);
		if (!parsed.success) throw new Error(`${file}: ${z.prettifyError(parsed.error)}`);
		return parsed.data;
	});

export function loadPlan(files: Record<string, unknown> = planFiles, coach: Record<string, unknown> = coachFiles): PlanSession[] {
	const coachWeeks = parseWeeks(coach);
	const problems = coachWeeks.flat().flatMap(restProblems);
	if (problems.length > 0) throw new Error(`head-coach/weeks:\n${problems.join('\n')}`);
	const replaced = new Set(coachWeeks.map((week) => week[0]?.week));
	const weeks = parseWeeks(files).filter((week) => !replaced.has(week[0]?.week));
	return planSessions([...weeks, ...coachWeeks]);
}
