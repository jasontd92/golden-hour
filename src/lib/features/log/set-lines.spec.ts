import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import weekOne from '../../../../plan/week-01.json' with { type: 'json' };
import weekSeven from '../../../../plan/week-07.json' with { type: 'json' };
import { blockProgress } from '#lib/domain/block-progress.ts';
import type { DayLog, LogRecord } from '#lib/domain/log.ts';
import { PlanSession, PlanWeek, Prescription } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import { restSeconds, type Rest } from './rest.ts';
import { canSkip, logSteps, nextLabel, offTarget, repRange, repsTarget, stepTitle, type LogStep } from './steps.ts';
import { openLogStore } from './store.ts';

const floorPress = { kind: 'fixedSets', movement: 'bench_press', name: 'DB floor press', sets: 3, reps: 8, repsTo: 10 } as const;
const barbellRow = { kind: 'fixedSets', movement: 'weighted_row', name: 'Barbell row', sets: 3, reps: 8, repsTo: 10 } as const;

// why: since r1 the committed plan carries these set lines itself (signed coach fixes); adding them again, as these tests once did, would log every set twice
const tue1 = PlanWeek.parse(weekOne).find((s) => s.id === 'evo5-w01-tue')!;
const tue7 = PlanWeek.parse(weekSeven).find((s) => s.id === 'evo5-w07-tue')!;
const accessory1 = tue1.blocks.findIndex((b) => b.name === 'Accessory');
const accessory7 = tue7.blocks.findIndex((b) => b.name === 'Accessory');

describe('the real plan carries the set lines these claims run on (positive control)', () => {
	it('week 1 Tuesday Accessory opens with DB floor press 3 × 8-10 and Barbell row 3 × 8-10, and is required', () => {
		expect(tue1.blocks[accessory1]?.prescriptions.slice(0, 2)).toEqual([floorPress, barbellRow]);
		expect(tue1.blocks[accessory1]?.optional).toBeUndefined();
	});

	it('week 7 Tuesday Accessory is optional and opens with Floor press 2 × 8 and Barbell row 2 × 8', () => {
		expect(tue7.blocks[accessory7]?.optional).toBe(true);
		expect(tue7.blocks[accessory7]?.prescriptions.slice(0, 2)).toEqual([
			{ kind: 'fixedSets', movement: 'bench_press', name: 'Floor press', sets: 2, reps: 8 },
			{ kind: 'fixedSets', movement: 'weighted_row', name: 'Barbell row', sets: 2, reps: 8 }
		]);
	});
});
const t0 = Date.parse('2026-12-01T17:00:00Z');
let dbCount = 0;

function harness(session: PlanSession) {
	const store = openLogStore(`set-lines-${dbCount++}`);
	let rest: Rest | undefined;
	let syncRequests = 0;
	const flow = () =>
		new LogFlow(session, {
			store: () => store,
			deviceId: () => 'device-1',
			recallRest: () => rest,
			keepRest: (next) => (rest = next),
			saved: () => syncRequests++,
			now: () => new Date(t0)
		});
	return { store, flow, rest: () => rest, syncRequests: () => syncRequests };
}

async function walkToBlock(flow: LogFlow, blockIndex: number) {
	await flow.resume();
	while (flow.step && flow.step.blockIndex !== blockIndex) {
		await flow.done();
		flow.advance();
	}
	expect(flow.step?.blockIndex).toBe(blockIndex);
}

describe('claim 1: a named fixedSets with a rep range', () => {
	it('the plan accepts repsTo only above reps (rules out 8-8 or 10-8 reaching the app)', () => {
		expect(Prescription.safeParse({ ...floorPress, repsTo: 9 }).success).toBe(true);
		expect(Prescription.safeParse({ ...floorPress, repsTo: 8 }).success).toBe(false);
		expect(Prescription.safeParse({ ...floorPress, repsTo: 7 }).success).toBe(false);
	});
});

describe('claim 2: the log flow walks a named rep-range prescription set by set', () => {
	const steps = logSteps(tue1);
	const range = steps.filter((s) => s.blockIndex === accessory1);
	const first = steps.indexOf(range[0]!);

	it('one step per set, three floor press then three rows, titled by name (rules out one step for the prescription, or "Bench press · 1 of 3")', () => {
		expect(range.map((s) => [s.movement, s.setIndex, s.setCount])).toEqual([
			['bench_press', 0, 3], ['bench_press', 1, 3], ['bench_press', 2, 3],
			['weighted_row', 0, 3], ['weighted_row', 1, 3], ['weighted_row', 2, 3]
		]);
		expect(range.map(stepTitle)).toEqual([
			'DB floor press · 1 of 3', 'DB floor press · 2 of 3', 'DB floor press · 3 of 3',
			'Barbell row · 1 of 3', 'Barbell row · 2 of 3', 'Barbell row · 3 of 3'
		]);
	});

	it('the step shows the range "8-10 reps" (rules out "8 reps")', () => {
		expect(range.map(repRange)).toEqual(Array(6).fill('8-10 reps'));
		expect(repsTarget(range[0]!)).toBe('8-10 reps');
	});

	it('the next-step label shows the range, for the next set and for the next group (rules out "8 bench presses" or "Bench presses 3 × 8")', () => {
		expect(nextLabel(steps, first - 1)).toBe('DB floor press 3 × 8-10');
		expect(nextLabel(steps, first)).toBe('8-10 reps');
		expect(nextLabel(steps, first + 2)).toBe('Barbell row 3 × 8-10');
		expect(nextLabel(steps, first + 3)).toBe('8-10 reps');
	});

	it('a count inside 8-10 is on target, one outside is off (rules out comparing with the lower bound only, or ignoring the upper)', () => {
		const step = range[0]!;
		expect([7, 8, 9, 10, 11].map((reps) => offTarget(step, reps))).toEqual([true, false, false, false, true]);
	});

	it('without a range, only the exact count is on target: pull-ups 5 (rules out a range check loosening old sets)', () => {
		const pullUp = steps.find((s) => s.movement === 'pull_up')!;
		expect([4, 5, 6].map((reps) => offTarget(pullUp, reps))).toEqual([true, false, true]);
		expect(stepTitle(pullUp)).toBe('Pull-up · 1 of 5');
	});

	it('the rep stepper starts at the lower bound, 8, and every set starts a rest timer (rules out starting at 10 or 0, or no rest after a ranged set)', async () => {
		const h = harness(tue1);
		const flow = h.flow();
		await walkToBlock(flow, accessory1);
		const ids: string[] = [];
		for (let i = 0; i < 6; i++) {
			expect(flow.step?.blockIndex, `set ${i}`).toBe(accessory1);
			expect(flow.reps, `set ${i}`).toBe(8);
			if (i === 1) flow.more();
			await flow.done();
			expect(flow.restEndsAt, `set ${i}`).toBe(t0 + restSeconds * 1000);
			expect(h.rest()?.entryId, `set ${i}`).toBe(flow.saved?.id);
			ids.push(flow.saved!.id);
			flow.advance();
		}
		expect(flow.onSession).toBe(true);
		const logged = (await (await h.store).entries()).filter((r) => ids.includes(r.id));
		expect(logged.map((r) => [r.blockIndex, r.prescriptionIndex, r.setIndex, r.movement, r.reps]).toSorted()).toEqual(
			[
				[accessory1, 0, 0, 'bench_press', 8], [accessory1, 0, 1, 'bench_press', 9], [accessory1, 0, 2, 'bench_press', 8],
				[accessory1, 1, 0, 'weighted_row', 8], [accessory1, 1, 1, 'weighted_row', 8], [accessory1, 1, 2, 'weighted_row', 8]
			].toSorted()
		);
	});
});

describe('claim 3: sets in an optional block can be skipped like enter-load sets', () => {
	const optional = logSteps(tue7).filter((s) => s.blockIndex === accessory7);

	it('every set of the optional block can be skipped; sets in other blocks cannot (rules out skipping keyed to a missing load or a name)', () => {
		expect(optional.map(canSkip)).toEqual([true, true, true, true]);
		expect(logSteps(tue7).filter((s) => s.blockIndex !== accessory7).map(canSkip)).toEqual(Array(8).fill(false));
		expect(logSteps(tue1).map(canSkip)).toEqual(Array(17).fill(false));
	});

	it('Skip on an optional set logs nothing, keeps no rest and moves to the next set (rules out saving a zero record)', async () => {
		const h = harness(tue7);
		const flow = h.flow();
		await walkToBlock(flow, accessory7);
		const before = await (await h.store).entries();
		const syncs = h.syncRequests();
		flow.skip();
		expect(flow.step).toMatchObject({ blockIndex: accessory7, movement: 'bench_press', setIndex: 1 });
		expect(flow.saved).toBeUndefined();
		expect(h.rest()).toBeUndefined();
		expect(await (await h.store).entries()).toEqual(before);
		expect(h.syncRequests()).toBe(syncs);
	});

	it('Skip does nothing on a set in a non-optional block, even a named range set (rules out every named set being skippable)', async () => {
		const h = harness(tue1);
		const flow = h.flow();
		await walkToBlock(flow, accessory1);
		const index = flow.index;
		flow.skip();
		expect(flow.index).toBe(index);
	});

	it('a skipped optional set counts as passed on resume once a later set is logged (rules out a reload going back to it)', async () => {
		const h = harness(tue7);
		const flow = h.flow();
		await walkToBlock(flow, accessory7);
		flow.skip();
		flow.skip();
		await flow.done();
		flow.advance();
		const reloaded = h.flow();
		await reloaded.resume();
		expect(reloaded.step).toMatchObject({ blockIndex: accessory7, movement: 'weighted_row', setIndex: 1 });
	});

	describe('block progress on Today', () => {
		let n = 0;
		const record = (session: PlanSession, blockIndex: number, prescriptionIndex: number, setIndex: number): LogRecord => ({
			id: `01938a5e-0000-7000-8000-${String(++n).padStart(12, '0')}`,
			sessionId: session.id,
			sessionDate: session.date,
			blockIndex,
			prescriptionIndex,
			setIndex,
			movement: 'weighted_row',
			reps: 8,
			loggedAt: '2026-12-01T17:00:00.000Z',
			deviceId: 'device-1',
			revision: 1
		});
		const progress = (session: PlanSession, sets: LogRecord[], blockIndex: number) => {
			const log: DayLog = { sets, session: undefined };
			const p = blockProgress(session, log)[blockIndex]!;
			return [p.done, p.total];
		};

		it('skipped floor press sets count once the rows are logged: 4 of 4 in the optional block, 3 of 6 in a required one (rules out only enter-load sets counting)', () => {
			expect(progress(tue7, [0, 1].map((s) => record(tue7, accessory7, 1, s)), accessory7)).toEqual([4, 4]);
			expect(progress(tue1, [0, 1, 2].map((s) => record(tue1, accessory1, 1, s)), accessory1)).toEqual([3, 6]);
		});

		it('a skipped first set counts once the next set of the same lift is logged, as it does on resume (rules out progress that only counts skips across lifts)', () => {
			const skipped = (steps: readonly LogStep[]) => steps.filter((s) => s.blockIndex === accessory7 && s.prescriptionIndex === 0 && s.setIndex === 0);
			expect(skipped(optional).map(canSkip)).toEqual([true]);
			expect(progress(tue7, [record(tue7, accessory7, 0, 1)], accessory7)).toEqual([2, 4]);
		});
	});
});
