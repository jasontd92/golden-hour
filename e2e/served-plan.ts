import { globSync, readFileSync } from 'node:fs';
import { PlanWeek, type PlanSession } from '../src/lib/domain/plan.ts';
import { frozenDirs } from './frozen-plan.ts';

const weeksIn = (dir: string): PlanWeek[] =>
	globSync(`${dir}week-*.json`)
		.sort()
		.map((file) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8'))));

// why: a head-coach week replaces the plan/ week of the same number, as the app's loadPlan does
export function weeksServed(planDir: string, coachDir: string): { coach: PlanWeek[]; plan: PlanWeek[] } {
	const coach = weeksIn(`${coachDir}weeks/`);
	const replaced = new Set(coach.map((week) => week[0]?.week));
	return { coach, plan: weeksIn(planDir).filter((week) => !replaced.has(week[0]?.week)) };
}

const frozen = weeksServed(`.${frozenDirs['/plan/']}`, `.${frozenDirs['/head-coach/']}`);

// why: the specs pick a kind of session, not a date, from the frozen copy their build serves; no live week can change the pick
export const servedPlan: PlanSession[] = [...frozen.coach, ...frozen.plan].flat().toSorted((a, b) => a.date.localeCompare(b.date));

export function servedSession(what: string, match: (session: PlanSession) => boolean): PlanSession {
	const found = servedPlan.find(match);
	if (!found) throw new Error(`no served session has ${what}; re-point this spec, or update e2e/fixtures`);
	return found;
}

export const isHard = (session: PlanSession) => session.blocks.some((b) => b.hard);

type Block = PlanSession['blocks'][number];
type Prescription = Block['prescriptions'][number];
type ForTime = Extract<Prescription, { kind: 'forTime' }>;

export const scoredCount = (session: PlanSession) => session.blocks.flatMap((b) => b.prescriptions).filter((p) => p.kind === 'forTime' || p.kind === 'amrap').length;

const only = (p: ForTime, ...movements: string[]) => p.movements.every((m) => movements.includes(m.movement));
const meters = (p: ForTime) => p.rounds * p.movements.reduce((sum, m) => sum + ('meters' in m ? (m.meters ?? 0) : 0), 0);
const reps = (p: ForTime, movement: string) => p.rounds * p.movements.reduce((sum, m) => sum + (m.movement === movement && 'reps' in m ? (m.reps ?? 0) : 0), 0);
// why: 1% takes a mile written as 1600 m or 1609.344 m, and a 400 written as a quarter mile
const isRun = (p: ForTime, distance: number) => only(p, 'run') && Math.abs(meters(p) - distance) <= distance * 0.01;

const testWork = {
	'run-400m': (p: ForTime) => isRun(p, 400),
	'mile-time-trial': (p: ForTime) => isRun(p, 1609.344),
	grace: (p: ForTime) => only(p, 'clean_and_jerk') && reps(p, 'clean_and_jerk') === 30,
	fran: (p: ForTime) => only(p, 'thruster', 'pull_up') && reps(p, 'thruster') === 45 && reps(p, 'pull_up') === 45
};

// why: the coach names blocks and puts others around a test as it likes, so a test's block is found by its scored work, never by its name or position
export function testBlock(session: PlanSession, test: keyof typeof testWork): Block {
	if (!session.tests?.includes(test)) throw new Error(`${session.date} does not carry the test ${test}`);
	const found = session.blocks.filter((b) => b.prescriptions.some((p) => p.kind === 'forTime' && testWork[test](p)));
	const [block] = found;
	if (!block || found.length > 1) throw new Error(`${found.length} blocks on ${session.date} prescribe the scored work of ${test}, not 1`);
	return block;
}
