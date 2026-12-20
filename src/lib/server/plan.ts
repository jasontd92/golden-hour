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
	const generated = parseWeeks(files);
	// why: a mid-week revision keeps the days already behind the athlete word for word, so a coach week can hold plan/ days, whose signed text may state rest; the rule is for what the coach wrote
	const signed = new Set(generated.flat().map((session) => JSON.stringify(session)));
	const problems = coachWeeks.flat().filter((session) => !signed.has(JSON.stringify(session))).flatMap(restProblems);
	if (problems.length > 0) throw new Error(`head-coach/weeks:\n${problems.join('\n')}`);
	const replaced = new Set(coachWeeks.map((week) => week[0]?.week));
	const weeks = generated.filter((week) => !replaced.has(week[0]?.week));
	return planSessions([...weeks, ...coachWeeks]);
}
