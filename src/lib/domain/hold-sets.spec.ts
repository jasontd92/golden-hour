import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withTimedHolds } from '../../../scripts/fixtures/timed-holds.ts';
import { blockProgress, unloggedRecordable } from './block-progress.ts';
import { implausibleLoads, weekDose } from './dose.ts';
import { holdPhases, timerAt } from './interval-timer.ts';
import { equipmentProblems } from './locations.ts';
import { LogEntry, LogRecord } from './log.ts';
import { PlanSession, PlanWeek, Prescription, prescriptionRest, restProblems } from './plan.ts';

// why: the coach's real week 2 as served on 2026-12-16; the same week with its plank and L-sit written as holdSets is what the coach writes now
const asReps = PlanWeek.parse(JSON.parse(readFileSync('scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json', 'utf8')));
const asHolds = withTimedHolds(asReps);
const thursday = asHolds.find((s) => s.date === '2026-12-10')!;
const lSitAt = thursday.blocks.findIndex((b) => b.name === 'L-sit');

const lSit = { kind: 'holdSets', movement: 'l_sit', sets: 4, seconds: 15, secondsTo: 20, caption: 'dip bars' } as const;
const thursdayWith = (hold: object, block: object = {}): PlanSession =>
	PlanSession.parse({ ...thursday, blocks: thursday.blocks.map((b, i) => (i === lSitAt ? { ...b, ...block, prescriptions: [hold] } : b)) });

const heldSet = (setIndex: number): LogRecord =>
	LogRecord.parse({
		id: `01938a5e-0000-7000-8000-00000000090${setIndex}`,
		sessionId: thursday.id,
		sessionDate: thursday.date,
		blockIndex: lSitAt,
		prescriptionIndex: 0,
		setIndex,
		movement: 'l_sit',
		reps: 1,
		seconds: 15,
		loggedAt: '2026-12-10T17:00:00.000Z',
		deviceId: 'device-1',
		revision: 1
	});

describe('claim 1: holdSets is a set prescription measured in seconds', () => {
	it('takes a movement, sets and seconds, and optionally a name, a high end, a load, a caption, its own rest and an effort rating (rules out a kind that drops a field the coach needs)', () => {
		expect(Prescription.parse({ kind: 'holdSets', movement: 'plank', sets: 3, seconds: 60 })).toEqual({ kind: 'holdSets', movement: 'plank', sets: 3, seconds: 60 });
		const full = { ...lSit, name: 'Weighted L-sit', load: 10, restSeconds: 90, rateEffort: true };
		expect(Prescription.parse(full)).toEqual(full);
	});

	it.each([
		['the high end equal to the low', { secondsTo: 15 }],
		['the high end below the low', { secondsTo: 10 }],
		['no seconds', { seconds: undefined }],
		['zero seconds', { seconds: 0, secondsTo: undefined }],
		['part seconds', { seconds: 12.5 }],
		['reps', { reps: 1 }]
	])('refuses %s (rules out a range the timer cannot run, or a hold counted as reps)', (_, over) => {
		expect(Prescription.safeParse({ ...lSit, ...over }).success).toBe(false);
	});
});

describe('claim 1: a hold counts as a block with sets everywhere fixed sets do', () => {
	it('block progress is n of 4 on the L-sit, partial at 1 and complete at 4 (rules out a hold block counted as one unit)', () => {
		const at = (n: number) => blockProgress(thursday, { sets: [0, 1, 2, 3].slice(0, n).map(heldSet), session: undefined })[lSitAt];
		expect([at(0), at(1), at(4)].map((p) => [p?.done, p?.total])).toEqual([[0, 4], [1, 4], [4, 4]]);
	});

	it('Mark done has the unlogged holds to record: 4, then 3 after one is logged (rules out a hold block with no Mark done)', () => {
		const block = thursday.blocks[lSitAt]!;
		expect(unloggedRecordable(block, lSitAt, { sets: [], session: undefined })).toBe(4);
		expect(unloggedRecordable(block, lSitAt, { sets: [heldSet(0)], session: undefined })).toBe(3);
	});

	it('a hold block with no rest is a problem; the block rest or the hold\'s own rest settles it, its own first (rules out restProblems skipping the new kind)', () => {
		expect(restProblems(thursdayWith(lSit, { restSeconds: undefined }))).toEqual([expect.stringContaining('2026-12-10 L-sit')]);
		expect(restProblems(thursdayWith(lSit, { restSeconds: 60 }))).toEqual([]);
		const own = thursdayWith({ ...lSit, restSeconds: 90 }, { restSeconds: undefined });
		expect(restProblems(own)).toEqual([]);
		const block = { ...own.blocks[lSitAt]!, restSeconds: 60 };
		expect(prescriptionRest(block, block.prescriptions[0]!)).toBe(90);
	});

	it('Trunk still alternates v-ups with a plank hold (rules out a hold not counting toward the two set prescriptions alternate needs)', () => {
		const tuesday = asHolds.find((s) => s.date === '2026-12-08')!;
		expect(tuesday.blocks.find((b) => b.name === 'Trunk')).toMatchObject({ alternate: true });
		expect(restProblems(tuesday)).toEqual([]);
	});

	it('a barbell hold outdoors and a 55 lb hold at the hotel are equipment problems; a plank outdoors is not (rules out holds skipping the equipment check)', () => {
		const at = (location: PlanSession['location'], hold: Prescription): PlanSession => ({ ...thursday, location, blocks: [{ ...thursday.blocks[lSitAt]!, prescriptions: [hold] }] });
		expect(equipmentProblems(at('outdoor', { kind: 'holdSets', movement: 'deadlift', sets: 3, seconds: 20 }))).not.toEqual([]);
		expect(equipmentProblems(at('hotel', { kind: 'holdSets', movement: 'weighted_row', sets: 3, seconds: 20, load: 55 }))).toEqual([expect.stringContaining('55')]);
		expect(equipmentProblems(at('outdoor', { kind: 'holdSets', movement: 'plank', sets: 3, seconds: 60 }))).toEqual([]);
	});

	it('the week\'s dose is the same whether its holds are written as sets of 1 or as holdSets (rules out a rewrite that drops 7 strength sets from the numbers the athlete sees)', () => {
		expect(weekDose(asHolds)).toEqual(weekDose(asReps));
		expect(weekDose([thursdayWith({ ...lSit, sets: 9 })]).otherStrengthSets - weekDose([thursday]).otherStrengthSets).toBe(5);
	});

	it('a 1 lb load on a hold is implausible, as on any set (rules out the load check skipping holds)', () => {
		expect(implausibleLoads([thursdayWith({ ...lSit, load: 1 })])).toEqual([expect.stringContaining('1 lb')]);
	});
});

describe('claim 4: the hold clock', () => {
	const at = (seconds: number, secondsTo: number | undefined, elapsed: number) => timerAt(holdPhases(seconds, secondsTo), { startedAt: 0, marks: [] }, elapsed * 1000);

	it('counts a 10 s get-ready, then up from 0 (rules out a hold that starts the moment Start is tapped, or a countdown logged as the time left)', () => {
		expect(at(15, undefined, 0)).toMatchObject({ index: -1, left: 10 });
		expect(at(15, undefined, 9)).toMatchObject({ index: -1, left: 1 });
		expect([10, 11, 24].map((s) => at(15, undefined, s).total)).toEqual([0, 1, 14]);
	});

	it('15 s ends at 15; 15-20 s runs through 15 and ends at 20, however late it is read (rules out stopping a range at its low end, or adding the time the phone slept)', () => {
		expect(at(15, undefined, 25)).toMatchObject({ finished: true, total: 15 });
		expect(at(15, 20, 25)).toMatchObject({ finished: false, total: 15 });
		expect(at(15, 20, 29)).toMatchObject({ finished: false, total: 19 });
		expect(at(15, 20, 30)).toMatchObject({ finished: true, total: 20 });
		expect(at(15, 20, 600)).toMatchObject({ finished: true, total: 20 });
	});
});

describe('claim 5: the log record keeps the seconds', () => {
	const { revision: _, ...entry } = heldSet(0);
	const { seconds: __, ...before } = entry;

	it('a set keeps whole seconds, and 0 for a hold that failed at once (rules out seconds stripped or refused)', () => {
		expect(LogEntry.parse(entry).seconds).toBe(15);
		expect(LogEntry.parse({ ...entry, seconds: 0 }).seconds).toBe(0);
	});

	it('a set logged before has no seconds key (rules out a required field that breaks stored logs)', () => {
		expect(LogEntry.parse(before)).not.toHaveProperty('seconds');
	});

	it.each([['part seconds', 12.5], ['negative', -1], ['text', '15']])('refuses %s (rules out storing a time the screens cannot show)', (_, seconds) => {
		expect(LogEntry.safeParse({ ...entry, seconds }).success).toBe(false);
	});
});
