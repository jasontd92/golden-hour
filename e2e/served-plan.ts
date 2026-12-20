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
