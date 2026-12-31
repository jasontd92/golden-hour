import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LogRecord, type DayLog } from '#lib/domain/log.ts';
import type { MovementId } from '#lib/domain/movements.ts';
import { PlanSession, PlanWeek, type Prescription } from '#lib/domain/plan.ts';
import { wendlerSet } from '#lib/domain/strength.ts';
import { blockLines, loggedText } from './prescription-lines.ts';

const plan = readdirSync('plan')
	.filter((file) => /^week-\d+\.json$/.test(file))
	.flatMap((file) => PlanWeek.parse(JSON.parse(readFileSync(`plan/${file}`, 'utf8'))));
const friday = plan.find((s) => s.date === '2026-12-04')!;

interface PlannedSet {
	movement: MovementId;
	reps: number;
	seconds?: number;
	load?: number | undefined;
}

function setsOf(p: Prescription): PlannedSet[] {
	if (p.kind === 'percentSets') return p.sets.map((set) => ({ movement: p.lift, reps: set.reps, load: wendlerSet(p.trainingMax, set.pct) }));
	if (p.kind === 'fixedSets') return Array.from({ length: p.sets }, () => ({ movement: p.movement, reps: p.reps, load: p.load }));
	if (p.kind === 'holdSets') return Array.from({ length: p.sets }, () => ({ movement: p.movement, reps: 1, seconds: p.seconds, load: p.load }));
	return p.kind === 'maxReps' ? [{ movement: p.movement, reps: 1 }] : [];
}

const asPlanned = (session: PlanSession): LogRecord[] =>
	session.blocks
		.flatMap((block, blockIndex) => block.prescriptions.flatMap((p, prescriptionIndex) => setsOf(p).map((set, setIndex) => ({ ...set, blockIndex, prescriptionIndex, setIndex }))))
		.map((set, i) =>
			LogRecord.parse({
				...set,
				id: `01938a5e-0000-7000-8000-${String(i).padStart(12, '0')}`,
				sessionDate: session.date,
				loggedAt: `${session.date}T17:00:00.000Z`,
				deviceId: 'device-1',
				revision: 1
			})
		);

const day = (sets: LogRecord[]): DayLog => ({ session: undefined, sets });
const shown = (session: PlanSession, blockIndex: number, sets: LogRecord[]) =>
	blockLines(session.blocks[blockIndex]!).flatMap((line) => loggedText(line, blockIndex, day(sets)) ?? []);

const only = (prescription: Prescription): PlanSession =>
	PlanSession.parse({ ...friday, blocks: [{ name: 'Lift', kind: 'strength', minutes: 10, hard: false, restSeconds: 90, prescriptions: [prescription] }] });

// why: undefined is a set recorded with no weight
const at = (prescription: Prescription, ...loads: (number | undefined)[]) => {
	const session = only(prescription);
	const planned = asPlanned(session);
	const sets = loads.map((load, i): LogRecord => {
		const set = { ...planned[i]! };
		delete set.load;
		return load === undefined ? set : { ...set, load };
	});
	return shown(session, 0, sets)[0];
};

const squats: Prescription = { kind: 'fixedSets', movement: 'back_squat', sets: 3, reps: 5, load: 225 };
const plank: Prescription = { kind: 'holdSets', movement: 'plank', sets: 3, seconds: 60, load: 25 };

describe('every set of the 13-week plan', () => {
	const loaded = plan.flatMap((session) => asPlanned(session).flatMap((set, i) => (set.load === undefined ? [] : [{ session, set, i }])));

	it('done at its planned weight, no line names a weight (rules out repeating the plan, or comparing a percent set with something other than its rounded weight)', () => {
		expect(loaded.length).toBeGreaterThan(100);
		for (const session of plan) {
			const entered = (set: LogRecord) => {
				const p = session.blocks[set.blockIndex]!.prescriptions[set.prescriptionIndex]!;
				return p.kind === 'fixedSets' && p.enterLoad === true;
			};
			const sets = asPlanned(session).filter((set) => !entered(set));
			const lines = session.blocks.flatMap((_, b) => shown(session, b, sets));
			expect(lines.filter((text) => text.includes('lb')), session.date).toEqual([]);
		}
	});

	it.each([-5, 5])('any one loaded set done %i lb off plan is named on exactly one line of its block (rules out a check of the first set only, or of one kind of prescription)', (change) => {
		for (const { session, set, i } of loaded) {
			const actual = set.load! + change;
			const sets = asPlanned(session).map((s, j) => (j === i ? { ...s, load: actual } : s));
			const naming = shown(session, set.blockIndex, sets).filter((text) => /^✓ .+ at .*lb$/.test(text) && text.split(/[^\d.]+/).includes(String(actual)));
			expect(naming, `${session.date} block ${set.blockIndex} set ${i}`).toHaveLength(1);
		}
	});
});

describe('several sets on one line', () => {
	it('one set at another weight gives each set its own, in set order (rules out one weight for all three, or a weight with no set to belong to)', () => {
		expect(at(squats, 225, 215, 225)).toBe('✓ 5/5/5 at 225/215/225 lb');
	});

	it('all at the same other weight says it once; all as planned says nothing (rules out "215/215/215", or noise on a normal day)', () => {
		expect(at(squats, 215, 215, 215)).toBe('✓ 5/5/5 at 215 lb');
		expect(at(squats, 225, 225, 225)).toBe('✓ 5/5/5');
	});

	it('part done, only the sets on record have a weight (rules out filling the open sets from the plan)', () => {
		expect(at(squats, 215)).toBe('✓ 5 at 215 lb');
		expect(at(squats, 225, 215)).toBe('✓ 5/5 at 225/215 lb');
	});
});

describe('a loaded hold', () => {
	it('names its seconds and the weight that differed (rules out a weight check for reps only)', () => {
		expect(at(plank, 25, 25, 25)).toBe('✓ 60/60/60 s');
		expect(at(plank, 25, 35, 25)).toBe('✓ 60/60/60 s at 25/35/25 lb');
	});
});

describe('a weight on record where the plan states none', () => {
	it('is shown (rules out comparing only when there is a planned weight)', () => {
		expect(at({ kind: 'maxReps', movement: 'pull_up' }, 20)).toMatch(/ at 20 lb$/);
		expect(at({ kind: 'fixedSets', movement: 'pull_up', sets: 2, reps: 5 }, undefined, 20)).toMatch(/^✓ 5\/5 at \D+20 lb$/);
	});
});

describe('an older set recorded with no weight', () => {
	it.each<[string, Prescription, number, number]>([
		['squats planned at 225', squats, 225, 230],
		['a plank planned at 25', plank, 25, 30]
	])('%s: beside a set at another weight it claims none of its own, and that weight is not spread over both (rules out the plan passed off as the record)', (_, prescription, planned, actual) => {
		const text = at(prescription, undefined, actual)!;
		expect(text).not.toMatch(new RegExp(`\\b${planned}\\b`));
		expect(text).toMatch(new RegExp(` at \\D+${actual} lb$`));
	});
});

describe('weights the athlete enters', () => {
	it('two sets on one line show both (rules out only the last, which hides the heavier set and any correction to the first)', () => {
		const entered: Prescription = { kind: 'fixedSets', movement: 'clean_and_jerk', sets: 2, reps: 1, enterLoad: true };
		expect(at(entered, 145, 135)).toMatch(/^✓ .*\b145\b.*\b135\b.* lb$/);
	});
});
