import { describe, expect, it } from 'vitest';
import weekOne from '../../../plan/week-01.json' with { type: 'json' };
import weekNine from '../../../plan/week-09.json' with { type: 'json' };
import { backOffAt, blockProgress } from './block-progress.ts';
import type { DayLog, LogRecord, SessionRecord } from './log.ts';
import { PlanSession, PlanWeek } from './plan.ts';

const week1 = PlanWeek.parse(weekOne);
const pressDay = week1.find((s) => s.date === '2026-12-01')!;
const fridaySingle = week1.find((s) => s.date === '2026-12-04')!;
const runDay = week1.find((s) => s.date === '2026-12-02')!;
const squatDay = PlanWeek.parse(weekNine).find((s) => s.date === '2027-01-25')!;

let n = 0;
const id = () => `01938a5e-0000-7000-8000-${String(++n).padStart(12, '0')}`;

const set = (session: PlanSession, blockIndex: number, prescriptionIndex: number, setIndex: number): LogRecord => ({
	id: id(),
	sessionId: session.id,
	sessionDate: session.date,
	blockIndex,
	prescriptionIndex,
	setIndex,
	movement: 'back_squat',
	reps: 5,
	loggedAt: '2026-12-01T16:00:00.000Z',
	deviceId: 'device-1',
	revision: 1
});

const saved = (session: PlanSession): SessionRecord => ({
	kind: 'session',
	id: id(),
	sessionId: session.id,
	sessionDate: session.date,
	rpe: 6,
	loggedAt: '2026-12-01T17:00:00.000Z',
	deviceId: 'device-1',
	revision: 1
});

const log = (sets: LogRecord[], session?: SessionRecord): DayLog => ({ sets, session });
const pairs = (session: PlanSession, day: DayLog) => blockProgress(session, day).map((p) => [p.done, p.total]);

const pressSets = [0, 1, 2].flatMap((s) => [set(pressDay, 1, 0, s), set(pressDay, 1, 1, s)]);

describe('blockProgress: what Today marks on each block (real Dec 1 Press + Pull-ups)', () => {
	it('nothing logged: every block is 0 done; free-text blocks count as one unit, press counts all 6 sets, pull-ups 5 (rules out counting free-text lines as sets)', () => {
		expect(pressDay.blocks.map((b) => b.name)).toEqual(['Warm-up', 'Shoulder press', 'Pull-ups', 'Accessory', 'Cool-down']);
		// why: since r1 the Accessory is two guided set lines (DB floor press 3 × 8-10, Barbell row 3 × 8-10), 6 sets; Warm-up and Cool-down stay free text
		expect(pairs(pressDay, log([]))).toEqual([[0, 1], [0, 6], [0, 5], [0, 6], [0, 1]]);
	});

	it('every press set, main and back-off, logged: the press block is 6 of 6 (rules out only the first percentSets counting, which would read 3 of 3 after three sets)', () => {
		expect(pairs(pressDay, log(pressSets))[1]).toEqual([6, 6]);
		expect(pairs(pressDay, log(pressSets.slice(0, 3)))[1]).toEqual([3, 6]);
	});

	it('a set logged twice counts once (rules out counting records instead of sets, which would read done before the block is)', () => {
		const twice = [set(pressDay, 1, 0, 0), set(pressDay, 1, 0, 0)];
		expect(pairs(pressDay, log(twice))[1]).toEqual([1, 6]);
	});

	it('a block with no loggable sets is not done because later sets are logged, only once the session is saved (rules out marking passed warm-ups done)', () => {
		const midway = pairs(pressDay, log(pressSets));
		expect(midway[0]).toEqual([0, 1]);
		const finished = pairs(pressDay, log(pressSets, saved(pressDay)));
		expect(midway[4]).toEqual([0, 1]);
		expect(finished[0]).toEqual([1, 1]);
		expect(finished[4]).toEqual([1, 1]);
	});

	it('saved with pull-ups and accessory sets never logged: pull-ups stay 0 of 5, accessory 0 of 6, press stays 6 of 6 (rules out "saved means every block done")', () => {
		expect(pairs(pressDay, log(pressSets, saved(pressDay)))).toEqual([[1, 1], [6, 6], [0, 5], [0, 6], [1, 1]]);
	});

	it('a run day with no sets: 0 of 1 until saved, then 1 of 1', () => {
		expect(pairs(runDay, log([]))).toEqual([[0, 1]]);
		expect(pairs(runDay, log([], saved(runDay)))).toEqual([[1, 1]]);
	});
});

describe('blockProgress: the optional log-the-weight single (real Dec 4 clean and jerk)', () => {
	const single = 1;
	// why: r1 split the build-up text into four face lines ahead of the single's set line, and added deadlift back-off sets (3 main + 3 back-off)
	const singleLine = 4;
	const deadlift = 2;

	it('not logged and not passed: 0 of 1', () => {
		expect(pairs(fridaySingle, log([]))[single]).toEqual([0, 1]);
	});

	it('logged: 1 of 1', () => {
		expect(pairs(fridaySingle, log([set(fridaySingle, single, singleLine, 0)]))[single]).toEqual([1, 1]);
	});

	it('passed over (a later deadlift set logged): counts once, 1 of 1 (rules out the skipped single holding the block at 0 of 1 forever)', () => {
		expect(pairs(fridaySingle, log([set(fridaySingle, deadlift, 0, 0)]))[single]).toEqual([1, 1]);
	});

	it('never logged but the session is saved: 1 of 1', () => {
		expect(pairs(fridaySingle, log([], saved(fridaySingle)))[single]).toEqual([1, 1]);
	});

	it('a later set does not pass over ordinary sets: deadlift 1 of 6 stays partial (rules out "passed" applied to every set)', () => {
		expect(pairs(fridaySingle, log([set(fridaySingle, deadlift, 0, 2)]))[deadlift]).toEqual([1, 6]);
	});
});

describe('backOffAt: a second percentSets of the same lift in one block is the back-off group', () => {
	it('Dec 1 press: the second percentSets is back-off, the first is not, free text is not', () => {
		const block = pressDay.blocks[1]!;
		expect(block.prescriptions.map((_, i) => backOffAt(block, i))).toEqual([false, true, false, false]);
	});

	it('Jan 25 squat: the back-off group after free-text lines is still back-off (rules out "the very next prescription only")', () => {
		const block = squatDay.blocks[1]!;
		expect(block.prescriptions.map((p) => p.kind)).toEqual(['percentSets', 'freeText', 'freeText', 'percentSets']);
		expect(block.prescriptions.map((_, i) => backOffAt(block, i))).toEqual([false, false, false, true]);
	});

	it('a second percentSets of a different lift is not back-off (rules out "any second percentSets")', () => {
		const first = pressDay.blocks[1]!.prescriptions[0]!;
		const block = { ...pressDay.blocks[1]!, prescriptions: [first, { ...first, lift: 'back_squat' as const }] };
		expect(backOffAt(block, 1)).toBe(false);
	});
});
