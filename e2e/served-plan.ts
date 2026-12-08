import { existsSync, readFileSync } from 'node:fs';
import { PlanWeek, planWeeks, type PlanSession } from '../src/lib/domain/plan.ts';

// why: head-coach/weeks/week-NN.json replaces plan/week-NN.json over time, so specs find a kind of session in what the app serves, not a fixed date
const file = (week: number) => {
	const name = `week-${String(week).padStart(2, '0')}.json`;
	return [`head-coach/weeks/${name}`, `plan/${name}`].find((f) => existsSync(f));
};

export const servedPlan: PlanSession[] = Array.from({ length: planWeeks }, (_, i) => file(i + 1))
	.filter((f): f is string => f !== undefined)
	.flatMap((f) => PlanWeek.parse(JSON.parse(readFileSync(f, 'utf8'))));

export function servedSession(what: string, match: (session: PlanSession) => boolean): PlanSession {
	const found = servedPlan.find(match);
	if (!found) throw new Error(`no served session has ${what}; the head coach removed it, so re-point this spec`);
	return found;
}

export const isHard = (session: PlanSession) => session.blocks.some((b) => b.hard);
