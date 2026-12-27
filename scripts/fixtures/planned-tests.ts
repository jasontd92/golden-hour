import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PlanWeek, type Block, type PlanSession, type Prescription } from '#lib/domain/plan.ts';

const repo = path.resolve(import.meta.dirname, '../..');

const read = (dir: string): PlanSession[] =>
	readdirSync(path.join(repo, dir))
		.filter((name) => /^week-\d+\.json$/.test(name))
		.toSorted()
		.flatMap((name) => PlanWeek.parse(JSON.parse(readFileSync(path.join(repo, dir, name), 'utf8'))));

const uses = (p: Prescription, movement: string) => 'movements' in p && p.movements.some((m) => m.movement === movement);

// why: a test session also holds a main lift, a run or a second test, so these say which of its prescriptions are this test. The day's percentSets are never the test
const partOf: Record<string, (p: Prescription) => boolean> = {
	'crossfit-total': (p) => p.kind === 'fixedSets',
	'strict-pullups-max': (p) => p.kind === 'maxReps' && p.movement === 'pull_up',
	'max-ring-dips': (p) => p.kind === 'maxReps' && p.movement === 'dip',
	'max-hspu': (p) => p.kind === 'maxReps' && p.movement === 'hspu',
	'run-400m': (p) => p.kind === 'forTime' && uses(p, 'run'),
	grace: (p) => p.kind === 'forTime' && uses(p, 'clean_and_jerk')
};
const wholeWorkout = (p: Prescription) => p.kind === 'forTime' || p.kind === 'intervals';

// why: the block plan has the L-sit only as text ("One max L-sit hold on the floor: log the seconds"), so its field is written here
const lSit: Prescription = { kind: 'holdSets', movement: 'l_sit', sets: 1, seconds: 30 };

export interface PlannedTestWork {
	id: string;
	date: string;
	week: number;
	location: PlanSession['location'];
	block: Block;
}

export function plannedTestWork(dir: 'plan' | 'e2e/fixtures/plan'): PlannedTestWork[] {
	return read(dir).flatMap((s) =>
		(s.tests ?? []).map((id) => {
			const prescriptions = id === 'max-l-sit' ? [lSit] : s.blocks.flatMap((b) => b.prescriptions).filter(partOf[id] ?? wholeWorkout);
			if (prescriptions.length === 0) throw new Error(`${s.date}: no work found for the planned test ${id}`);
			return { id, date: s.date, week: s.week, location: s.location, block: { name: id, kind: 'metcon', minutes: 20, hard: true, restSeconds: 180, prescriptions } };
		})
	);
}

export const testBlock = (tests: readonly PlannedTestWork[], id: string): Block => {
	const found = tests.find((t) => t.id === id);
	if (!found) throw new Error(`the block plan has no test ${id}`);
	return found.block;
};
