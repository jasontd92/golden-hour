import { restProblems, type PlanSession, type PlanWeek } from './plan.ts';
import { planSessions } from './schedule.ts';

export interface ServedPlan {
	plan: PlanSession[];
	problems: string[];
}

// why: the one definition of a publishable coach week; the app builds from it, the coach's retry is told its problems and the evals grade by it, so a week can't pass one and be refused by another
export function servePlan(generated: readonly PlanWeek[], coachWeeks: readonly PlanWeek[]): ServedPlan {
	// why: a mid-week revision keeps the days already behind the athlete word for word, so a coach week can hold plan/ days, whose signed text may state rest; the rule is for what the coach wrote
	const signed = new Set(generated.flat().map((session) => JSON.stringify(session)));
	const problems = coachWeeks.flat().filter((session) => !signed.has(JSON.stringify(session))).flatMap(restProblems);
	const replaced = new Set(coachWeeks.map((week) => week[0]?.week));
	try {
		return { plan: planSessions([...generated.filter((week) => !replaced.has(week[0]?.week)), ...coachWeeks]), problems };
	} catch (error) {
		return { plan: [], problems: [...problems, (error as Error).message] };
	}
}
