import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import weekOne from '../../../../plan/week-01.json' with { type: 'json' };
import weekSeven from '../../../../plan/week-07.json' with { type: 'json' };
import weekNine from '../../../../plan/week-09.json' with { type: 'json' };
import { blockProgress } from '#lib/domain/block-progress.ts';
import type { DayLog, LogRecord } from '#lib/domain/log.ts';
import { PlanSession, PlanWeek, Prescription } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import type { Rest } from './rest.ts';
import { canSkip, logSteps, nextLabel, offTarget, repRange, repsTarget, stepTitle, type LogStep } from './steps.ts';
import { openLogStore } from './store.ts';

const floorPress = { kind: 'fixedSets', movement: 'bench_press', name: 'DB floor press', sets: 3, reps: 8, repsTo: 10 } as const;
const barbellRow = { kind: 'fixedSets', movement: 'weighted_row', name: 'Barbell row', sets: 3, reps: 8, repsTo: 10 } as const;

// why: since r1 the committed plan carries these set lines itself (signed coach fixes); adding them again, as these tests once did, would log every set twice
const tue1 = PlanWeek.parse(weekOne).find((s) => s.id === 'evo5-w01-tue')!;
const tue7 = PlanWeek.parse(weekSeven).find((s) => s.id === 'evo5-w07-tue')!;
const accessory1 = tue1.blocks.findIndex((b) => b.name === 'Accessory');
const accessory7 = tue7.blocks.findIndex((b) => b.name === 'Accessory');
// why: since #55, weeks 1-7 Tuesday say "Alternate" and walk press, row, press, row; week 9 says "All push-up sets first, then rows" and stays sequential
const tue9 = PlanWeek.parse(weekNine).find((s) => s.id === 'evo5-w09-tue')!;
const accessory9 = tue9.blocks.findIndex((b) => b.name === 'Accessory');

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

	it('weeks 1 and 7 Tuesday Accessory are marked alternate; week 9, Close-hand push-up 3 × 6-8 then Barbell row 3 × 6-8, is not', () => {
		expect([tue1.blocks[accessory1]?.alternate, tue7.blocks[accessory7]?.alternate]).toEqual([true, true]);
		expect(tue9.blocks[accessory9]?.alternate).toBeUndefined();
		expect(tue9.blocks[accessory9]?.prescriptions.slice(0, 2)).toEqual([
			{ kind: 'fixedSets', movement: 'push_up', name: 'Close-hand push-up', sets: 3, reps: 6, repsTo: 8 },
			{ kind: 'fixedSets', movement: 'weighted_row', name: 'Barbell row', sets: 3, reps: 6, repsTo: 8 }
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
	const steps9 = logSteps(tue9);
	const sequential = steps9.filter((s) => s.blockIndex === accessory9);
	const first9 = steps9.indexOf(sequential[0]!);

	it('one step per set, titled by name: week 1 alternates floor press and row, week 9 walks three push-ups then three rows (rules out one step for the prescription, or "Bench press · 1 of 3")', () => {
		expect(range.map((s) => [s.movement, s.setIndex, s.setCount])).toEqual([
			['bench_press', 0, 3], ['weighted_row', 0, 3], ['bench_press', 1, 3],
			['weighted_row', 1, 3], ['bench_press', 2, 3], ['weighted_row', 2, 3]
		]);
		expect(range.map(stepTitle)).toEqual([
			'DB floor press · 1 of 3', 'Barbell row · 1 of 3', 'DB floor press · 2 of 3',
			'Barbell row · 2 of 3', 'DB floor press · 3 of 3', 'Barbell row · 3 of 3'
		]);
		expect(sequential.map(stepTitle)).toEqual([
			'Close-hand push-up · 1 of 3', 'Close-hand push-up · 2 of 3', 'Close-hand push-up · 3 of 3',
			'Barbell row · 1 of 3', 'Barbell row · 2 of 3', 'Barbell row · 3 of 3'
		]);
	});

	it('the step shows the range "8-10 reps" (rules out "8 reps")', () => {
		expect(range.map(repRange)).toEqual(Array(6).fill('8-10 reps'));
		expect(repsTarget(range[0]!)).toBe('8-10 reps');
	});

	it('sequential week 9: the next-step label shows the range, for the next set and for the next group (rules out "6 push-ups" or "Push-ups 3 × 6")', () => {
		expect(nextLabel(steps9, first9 - 1)).toBe('Close-hand push-up 3 × 6-8');
		expect(nextLabel(steps9, first9)).toBe('6-8 reps');
		expect(nextLabel(steps9, first9 + 2)).toBe('Barbell row 3 × 6-8');
		expect(nextLabel(steps9, first9 + 3)).toBe('6-8 reps');
	});

	// why: re-prescribed for PR #56: a switch to another lift now carries its target after the title
	it('alternating week 1: the next-step label shows each group with its range, then names the lift and its range at each switch (rules out "8 bench presses", "Bench presses 3 × 8", "8-10 reps" with no lift, or the lift with no target)', () => {
		expect(nextLabel(steps, first - 1)).toBe('DB floor press 3 × 8-10');
		expect(nextLabel(steps, first)).toBe('Barbell row 3 × 8-10');
		expect(nextLabel(steps, first + 1)).toBe('DB floor press · 2 of 3 · 8-10 reps');
		expect(nextLabel(steps, first + 2)).toBe('Barbell row · 2 of 3 · 8-10 reps');
	});

	it('a count inside 8-10 is on target, one outside is off (rules out comparing with the lower bound only, or ignoring the upper)', () => {
		const step = range[0]!;
		expect([7, 8, 9, 10, 11].map((reps) => offTarget(step, reps))).toEqual([true, false, false, false, true]);
	});

	// why: re-prescribed for movement variants: every pull-up in the plan is strict, and the title names it so
	it('without a range, only the exact count is on target: pull-ups 5 (rules out a range check loosening old sets)', () => {
		const pullUp = steps.find((s) => s.movement === 'pull_up')!;
		expect([4, 5, 6].map((reps) => offTarget(pullUp, reps))).toEqual([true, false, true]);
		expect(stepTitle(pullUp)).toBe('Strict pull-up · 1 of 5');
	});

	// why: re-prescribed for PR #56: week 9 Tuesday Accessory says "Rest 60-90 s", so each rest is the low end, 60 s, not the 90 s default
	it('sequential week 9: the rep stepper starts at the lower bound, 6, and every set starts the block\'s 60 s rest (rules out starting at 8 or 0, no rest after a ranged set, or the 90 s default)', async () => {
		expect(tue9.blocks[accessory9]!.prescriptions.some((p) => p.kind === 'freeText' && p.text.includes('Rest 60-90 s'))).toBe(true);
		const h = harness(tue9);
		const flow = h.flow();
		await walkToBlock(flow, accessory9);
		const ids: string[] = [];
		for (let i = 0; i < 6; i++) {
			expect(flow.step?.blockIndex, `set ${i}`).toBe(accessory9);
			expect(flow.reps, `set ${i}`).toBe(6);
			if (i === 1) flow.more();
			await flow.done();
			expect(flow.restEndsAt, `set ${i}`).toBe(t0 + 60_000);
			expect(h.rest()?.endsAt, `set ${i}`).toBe(t0 + 60_000);
			expect(h.rest()?.entryId, `set ${i}`).toBe(flow.saved?.id);
			ids.push(flow.saved!.id);
			flow.advance();
		}
		expect(flow.step?.blockIndex).not.toBe(accessory9);
		const logged = (await (await h.store).entries()).filter((r) => ids.includes(r.id));
		expect(logged.map((r) => [r.blockIndex, r.prescriptionIndex, r.setIndex, r.movement, r.reps]).toSorted()).toEqual(
			[
				[accessory9, 0, 0, 'push_up', 6], [accessory9, 0, 1, 'push_up', 7], [accessory9, 0, 2, 'push_up', 6],
				[accessory9, 1, 0, 'weighted_row', 6], [accessory9, 1, 1, 'weighted_row', 6], [accessory9, 1, 2, 'weighted_row', 6]
			].toSorted()
		);
	});

	// why: re-prescribed for PR #56: week 1 Tuesday Accessory says "rest 60-75 s after each pair", so each rest is 60 s
	it('alternating week 1: the rep stepper starts at 8 on every set, and the block\'s 60 s rest starts after each row, never after a press (rules out starting at 10 or 0, no rest after a ranged pair, a rest after a press, or the 90 s default)', async () => {
		const h = harness(tue1);
		const flow = h.flow();
		await walkToBlock(flow, accessory1);
		const ids: string[] = [];
		for (let i = 0; i < 6; i++) {
			expect(flow.step?.blockIndex, `set ${i}`).toBe(accessory1);
			expect(flow.reps, `set ${i}`).toBe(8);
			if (i === 2) flow.more();
			await flow.done();
			if (i % 2 === 1) {
				expect(flow.restEndsAt, `set ${i}`).toBe(t0 + 60_000);
				expect(h.rest()?.endsAt, `set ${i}`).toBe(t0 + 60_000);
				expect(h.rest()?.entryId, `set ${i}`).toBe(flow.saved?.id);
			} else {
				expect(flow.restEndsAt, `set ${i}`).toBeUndefined();
				expect(h.rest(), `set ${i}`).toBeUndefined();
			}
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

describe('PR #56 claim 1: the rest timer after a saved set follows the block\'s prescribed rest, with no default', () => {
	const tue1Plan = PlanWeek.parse(weekOne).find((s) => s.id === 'evo5-w01-tue')!;
	const pullUps1 = tue1Plan.blocks.findIndex((b) => b.name === 'Pull-ups');
	const press1 = tue1Plan.blocks.findIndex((b) => b.name === 'Shoulder press');
	const pullUps7 = tue7.blocks.findIndex((b) => b.name === 'Pull-ups');

	async function restsAfterEachSet(session: PlanSession, blockIndex: number): Promise<(number | undefined)[]> {
		const h = harness(session);
		const flow = h.flow();
		await walkToBlock(flow, blockIndex);
		const rests: (number | undefined)[] = [];
		while (flow.step?.blockIndex === blockIndex) {
			await flow.done();
			expect(h.rest()?.endsAt).toBe(flow.restEndsAt);
			rests.push(flow.restEndsAt === undefined ? undefined : (flow.restEndsAt - t0) / 1000);
			flow.advance();
		}
		return rests;
	}

	it('Jan 12 Pull-ups ("rest 75 s"): every one of its sets rests 75 s (rules out the 90 s default, or a rest read from another block)', async () => {
		expect(tue7.date).toBe('2027-01-12');
		expect(tue7.blocks[pullUps7]!.prescriptions.some((p) => p.kind === 'freeText' && p.text.includes('rest 75 s'))).toBe(true);
		const rests = await restsAfterEachSet(tue7, pullUps7);
		expect(rests.length).toBeGreaterThan(1);
		expect(rests).toEqual(Array(rests.length).fill(75));
	});

	it('Dec 1 Pull-ups ("rest 60–75 s"): 60 s after each of its 5 sets (rules out the high end of the range)', async () => {
		expect(await restsAfterEachSet(tue1Plan, pullUps1)).toEqual([60, 60, 60, 60, 60]);
	});

	// why: re-prescribed for the typed-rest change: there is no 90 s default; the generator reads the block's Rest detail "Main sets 2 min" into 120
	it('Dec 1 Shoulder press rests 120 s, read from its Rest detail "Main sets 2 min", after every set (rules out the old 90 s default, no timer, or the next block\'s 60 s leaking back)', async () => {
		expect(tue1Plan.blocks[press1]!.detail?.find((d) => d.label === 'Rest')?.text).toBe('Main sets 2 min. Back-off sets 60-90 s.');
		expect(tue1Plan.blocks[press1]!.restSeconds).toBe(120);
		const rests = await restsAfterEachSet(tue1Plan, press1);
		expect(rests).toHaveLength(6);
		expect(rests).toEqual(Array(6).fill(120));
	});

	it('a block with no prescribed rest starts a count-up from the set: restEndsAt is the set\'s loggedAt, kept for reload (rules out a silent 90 s default, or no timer at all)', async () => {
		const bare = PlanSession.parse({ ...tue1Plan, blocks: tue1Plan.blocks.map((b, i) => (i === press1 ? { ...b, restSeconds: undefined } : b)) });
		expect(bare.blocks[press1]!.restSeconds).toBeUndefined();
		const h = harness(bare);
		const flow = h.flow();
		await walkToBlock(flow, press1);
		await flow.done();
		expect(flow.saved).toBeDefined();
		expect(flow.restEndsAt).toBe(Date.parse(flow.saved!.loggedAt));
		expect(flow.restEndsAt).toBe(t0);
		expect(h.rest()).toMatchObject({ entryId: flow.saved!.id, endsAt: t0 });
	});

	it('the step carries its block\'s rest, and only its own: Dec 1 press steps 120, pull-up and accessory steps 60 (rules out a session-wide rest)', () => {
		const steps = logSteps(tue1Plan);
		expect(steps.filter((s) => s.blockIndex === press1).map((s) => s.restSeconds)).toEqual(Array(6).fill(120));
		expect(steps.filter((s) => s.blockIndex === pullUps1).map((s) => s.restSeconds)).toEqual(Array(5).fill(60));
		expect(steps.filter((s) => s.blockIndex === accessory1).map((s) => s.restSeconds)).toEqual(Array(6).fill(60));
	});
});

describe('claim 3: sets in an optional block can be skipped like enter-load sets', () => {
	const optional = logSteps(tue7).filter((s) => s.blockIndex === accessory7);

	it('every set of the optional block can be skipped; sets in other blocks cannot (rules out skipping keyed to a missing load or a name)', () => {
		expect(optional.map(canSkip)).toEqual([true, true, true, true]);
		expect(logSteps(tue7).filter((s) => s.blockIndex !== accessory7).map(canSkip)).toEqual(Array(8).fill(false));
		expect(logSteps(tue1).map(canSkip)).toEqual(Array(17).fill(false));
	});

	it('Skip on an optional set logs nothing, keeps no rest and moves to the next set, the row it alternates with (rules out saving a zero record)', async () => {
		const h = harness(tue7);
		const flow = h.flow();
		await walkToBlock(flow, accessory7);
		const before = await (await h.store).entries();
		const syncs = h.syncRequests();
		flow.skip();
		expect(flow.step).toMatchObject({ blockIndex: accessory7, prescriptionIndex: 1, movement: 'weighted_row', setIndex: 0 });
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

		it('a skipped first press and row count once the next press is logged, as they do on resume (rules out progress that only counts skips across lifts, or in the old press-then-row order)', () => {
			const skipped = (steps: readonly LogStep[]) => steps.filter((s) => s.blockIndex === accessory7 && s.setIndex === 0);
			expect(skipped(optional).map(canSkip)).toEqual([true, true]);
			expect(progress(tue7, [record(tue7, accessory7, 0, 1)], accessory7)).toEqual([3, 4]);
		});

		it('a skipped first press counts once the row after it is logged (rules out counting a skip only when the same lift is logged)', () => {
			expect(progress(tue7, [record(tue7, accessory7, 1, 0)], accessory7)).toEqual([2, 4]);
		});
	});
});
