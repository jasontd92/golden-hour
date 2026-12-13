import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import weekOne from '../../../../scripts/fixtures/pr54-app-text/plan/week-01.json' with { type: 'json' };
import weekSeven from '../../../../scripts/fixtures/pr54-app-text/plan/week-07.json' with { type: 'json' };
import weekEight from '../../../../scripts/fixtures/pr54-app-text/plan/week-08.json' with { type: 'json' };
import { blockProgress } from '#lib/domain/block-progress.ts';
import type { LogRecord } from '#lib/domain/log.ts';
import { PlanSession, PlanWeek, type Prescription } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import type { Rest } from './rest.ts';
import { logSteps, nextLabel, stepTitle, type LogStep } from './steps.ts';
import { openLogStore } from './store.ts';

// why: PR #54's plan predates the fields; scripts/plan-alternate.spec.ts proves the generator marks exactly these blocks.
// why: there is no default rest any more, so the claim 3 sessions prescribe one on the Accessory block
const restSeconds = 60;
const tuesday = (week: unknown, id: string) => PlanWeek.parse(week).find((s) => s.id === id)!;
const withBlockRest = (session: PlanSession) =>
	PlanSession.parse({ ...session, blocks: session.blocks.map((b) => (b.name === 'Accessory' ? { ...b, restSeconds } : b)) });
const accessoryOf = (session: PlanSession) => session.blocks.findIndex((b) => b.name === 'Accessory');
const marked = (session: PlanSession) =>
	PlanSession.parse({ ...session, blocks: session.blocks.map((b) => (b.name === 'Accessory' ? { ...b, alternate: true } : b)) });
const withSetCounts = (session: PlanSession, press: number, row: number) =>
	PlanSession.parse({
		...session,
		blocks: session.blocks.map((b) =>
			b.name === 'Accessory'
				? { ...b, prescriptions: b.prescriptions.map((p, i): Prescription => (p.kind === 'fixedSets' ? { ...p, sets: i === 0 ? press : row } : p)) }
				: b
		)
	});

const week1Plain = tuesday(weekOne, 'evo5-w01-tue');
const week1 = marked(week1Plain);
const week7 = marked(tuesday(weekSeven, 'evo5-w07-tue'));
const week8 = tuesday(weekEight, 'evo5-w08-tue');
const acc1 = accessoryOf(week1);
const acc7 = accessoryOf(week7);
const acc8 = accessoryOf(week8);

const inBlock = (session: PlanSession, blockIndex: number) => logSteps(session).filter((s) => s.blockIndex === blockIndex);
const shape = (steps: readonly LogStep[]) => steps.map((s) => `${s.prescriptionIndex}.${s.setIndex}`);

const t0 = Date.parse('2026-12-01T17:00:00Z');
let dbCount = 0;
function harness(session: PlanSession) {
	const store = openLogStore(`alternate-${dbCount++}`);
	let rest: Rest | undefined;
	const flow = () =>
		new LogFlow(session, {
			store: () => store,
			deviceId: () => 'device-1',
			recallRest: () => rest,
			keepRest: (next) => (rest = next),
			saved: () => {},
			now: () => new Date(t0)
		});
	return { store, flow, rest: () => rest };
}

async function walkToBlock(flow: LogFlow, blockIndex: number) {
	await flow.resume();
	while (flow.step && flow.step.blockIndex !== blockIndex) {
		await flow.done();
		flow.advance();
	}
	expect(flow.step?.blockIndex).toBe(blockIndex);
}

async function restsThroughBlock(session: PlanSession, blockIndex: number) {
	const h = harness(withBlockRest(session));
	const flow = h.flow();
	await walkToBlock(flow, blockIndex);
	const seen: string[] = [];
	while (flow.step?.blockIndex === blockIndex) {
		await flow.done();
		const rested = flow.restEndsAt === t0 + restSeconds * 1000 && h.rest()?.entryId === flow.saved?.id;
		const none = flow.restEndsAt === undefined && h.rest() === undefined;
		seen.push(`${flow.step.prescriptionIndex}.${flow.step.setIndex} ${rested ? 'rest' : none ? 'none' : 'mixed'}`);
		flow.advance();
	}
	return seen;
}

describe('claim 2: a marked block logs press 1, row 1, press 2, row 2 ... (real PR #54 week 1 Tuesday)', () => {
	it('week 1 Tuesday Accessory: floor press and row interleave set by set (rules out the old all-press-then-all-rows order)', () => {
		expect(inBlock(week1, acc1).map(stepTitle)).toEqual([
			'DB floor press · 1 of 3', 'Barbell row · 1 of 3',
			'DB floor press · 2 of 3', 'Barbell row · 2 of 3',
			'DB floor press · 3 of 3', 'Barbell row · 3 of 3'
		]);
	});

	it('the same block without the field keeps the old order, though its text says "Alternate press and row" (rules out the app reading prose)', () => {
		expect(week1Plain.blocks[acc1]!.prescriptions.some((p) => p.kind === 'freeText' && p.text.startsWith('Alternate press and row'))).toBe(true);
		expect(shape(inBlock(week1Plain, acc1))).toEqual(['0.0', '0.1', '0.2', '1.0', '1.1', '1.2']);
	});

	it('unmarked week 8 ("All push-up sets first, then rows") keeps push-ups then rows (rules out interleaving every two-lift block)', () => {
		expect(shape(inBlock(week8, acc8))).toEqual(['0.0', '0.1', '1.0', '1.1']);
	});

	it('unequal counts interleave while both last, then finish the rest: 3 press + 2 row, and 1 press + 3 row (rules out dropping the extra sets, or bunching them)', () => {
		expect(shape(inBlock(withSetCounts(week1, 3, 2), acc1))).toEqual(['0.0', '1.0', '0.1', '1.1', '0.2']);
		expect(shape(inBlock(withSetCounts(week1, 1, 3), acc1))).toEqual(['0.0', '1.0', '1.1', '1.2']);
	});

	it('every other block of the session keeps its steps exactly (rules out reordering outside the marked block)', () => {
		const outside = (session: PlanSession) => logSteps(session).filter((s) => s.blockIndex !== acc1);
		expect(outside(week1).length).toBeGreaterThan(0);
		expect(outside(week1)).toEqual(outside(week1Plain));
	});
});

describe('claim 3: rest follows each pair, not the first set of a pair', () => {
	it('week 1 marked: no rest after a press, rest after each row (rules out a rest timer after every set, or none at all)', async () => {
		expect(await restsThroughBlock(week1, acc1)).toEqual(['0.0 none', '1.0 rest', '0.1 none', '1.1 rest', '0.2 none', '1.2 rest']);
	});

	it('once only one side remains, rest follows each set: 3 press + 2 row, and 1 press + 3 row (rules out "no rest after any press")', async () => {
		expect(await restsThroughBlock(withSetCounts(week1, 3, 2), acc1)).toEqual(['0.0 none', '1.0 rest', '0.1 none', '1.1 rest', '0.2 rest']);
		expect(await restsThroughBlock(withSetCounts(week1, 1, 3), acc1)).toEqual(['0.0 none', '1.0 rest', '1.1 rest', '1.2 rest']);
	});

	it('an unmarked block still rests after every set: week 8 (rules out the pair rule leaking to sequential blocks)', async () => {
		expect(await restsThroughBlock(week8, acc8)).toEqual(['0.0 rest', '0.1 rest', '1.0 rest', '1.1 rest']);
	});

	it('resuming after the first set of a pair opens the second, not the saved press (rules out a reload landing back on press 1)', async () => {
		const h = harness(week1);
		const flow = h.flow();
		await walkToBlock(flow, acc1);
		await flow.done();
		const reloaded = h.flow();
		await reloaded.resume();
		expect(reloaded.step).toMatchObject({ blockIndex: acc1, prescriptionIndex: 1, setIndex: 0 });
		expect(reloaded.saved).toBeUndefined();
		expect(reloaded.restEndsAt).toBeUndefined();
	});

	it('resuming after the pair, with its rest running, shows the row resting; once the rest is gone, press 2 (rules out the pair rule breaking resume)', async () => {
		const h = harness(withBlockRest(week1));
		const flow = h.flow();
		await walkToBlock(flow, acc1);
		await flow.done();
		flow.advance();
		await flow.done();
		const resting = h.flow();
		await resting.resume();
		expect(resting.step).toMatchObject({ prescriptionIndex: 1, setIndex: 0 });
		expect(resting.restEndsAt).toBe(t0 + restSeconds * 1000);
		resting.advance();
		const reloaded = h.flow();
		await reloaded.resume();
		expect(reloaded.step).toMatchObject({ prescriptionIndex: 0, setIndex: 1 });
	});
});

let n = 0;
const record = (session: PlanSession, blockIndex: number, prescriptionIndex: number, setIndex: number): LogRecord => ({
	id: `01938a5e-0000-7000-8000-${String(++n).padStart(12, '0')}`,
	sessionId: session.id,
	sessionDate: session.date,
	blockIndex,
	prescriptionIndex,
	setIndex,
	movement: prescriptionIndex === 0 ? 'bench_press' : 'weighted_row',
	reps: 8,
	loggedAt: '2026-12-01T17:00:00.000Z',
	deviceId: 'device-1',
	revision: 1
});
const progress = (session: PlanSession, blockIndex: number, sets: [number, number][]) => {
	const p = blockProgress(session, { sets: sets.map(([pi, si]) => record(session, blockIndex, pi, si)), session: undefined })[blockIndex]!;
	return [p.done, p.total];
};

describe('claim 4: block progress and Today marks count every set once, in the new order', () => {
	it('week 1 marked: each logged set counts once and the block is 6 of 6 when all six are logged (rules out a total other than 6, or double counting)', () => {
		expect(progress(week1, acc1, [])).toEqual([0, 6]);
		expect(progress(week1, acc1, [[0, 0], [1, 0]])).toEqual([2, 6]);
		expect(progress(week1, acc1, [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]])).toEqual([6, 6]);
	});

	it('a required block never counts a skipped set: row 1 logged without press 1 is 1 of 6 (rules out passing over required sets)', () => {
		expect(progress(week1, acc1, [[1, 0]])).toEqual([1, 6]);
	});

	describe('optional week 7 Tuesday Accessory (2 press + 2 row, marked)', () => {
		it('the real block is optional with two sets of each lift', () => {
			const block = week7.blocks[acc7]!;
			expect(block.optional).toBe(true);
			expect(block.prescriptions.flatMap((p) => (p.kind === 'fixedSets' ? [p.sets] : []))).toEqual([2, 2]);
		});

		it('press 1 skipped, row 1 logged: 2 of 4; press 2 is not passed yet (rules out the old order, where any row passes every press: 3 of 4)', () => {
			expect(progress(week7, acc7, [[1, 0]])).toEqual([2, 4]);
		});

		it('press 2 logged alone: press 1 and row 1 count as passed, 3 of 4 (rules out the old order, where row 1 still waits: 2 of 4)', () => {
			expect(progress(week7, acc7, [[0, 1]])).toEqual([3, 4]);
		});

		it('not before: press 1 logged alone leaves row 1 open, 1 of 4; row 2 logged alone passes all three before it, 4 of 4', () => {
			expect(progress(week7, acc7, [[0, 0]])).toEqual([1, 4]);
			expect(progress(week7, acc7, [[1, 1]])).toEqual([4, 4]);
		});

		it('in the flow, skip press 1 and log row 1, then reload: it opens press 2 (rules out resume going back to press 1 or jumping to row 2)', async () => {
			const h = harness(week7);
			const flow = h.flow();
			await walkToBlock(flow, acc7);
			expect(flow.step).toMatchObject({ prescriptionIndex: 0, setIndex: 0 });
			flow.skip();
			expect(flow.step).toMatchObject({ prescriptionIndex: 1, setIndex: 0 });
			await flow.done();
			flow.advance();
			const after = h.flow();
			await after.resume();
			expect(after.step).toMatchObject({ blockIndex: acc7, prescriptionIndex: 0, setIndex: 1 });
		});
	});
});

// why: re-prescribed for PR #56: a switch to another lift, past its first set, reads "<title> · <n> of <N> · <target>"
describe('claim 5: the next-step label names the lift, and its target, when the next set is a different lift in the same block', () => {
	const steps = logSteps(week1);
	const first = steps.findIndex((s) => s.blockIndex === acc1);

	it('press 1 → "Barbell row 3 × 8-10", row 1 → "DB floor press · 2 of 3 · 8-10 reps", press 2 → "Barbell row · 2 of 3 · 8-10 reps" (rules out "8-10 reps", which names no lift, or the lift with no target)', () => {
		expect([0, 1, 2, 3, 4].map((k) => nextLabel(steps, first + k))).toEqual([
			'Barbell row 3 × 8-10',
			'DB floor press · 2 of 3 · 8-10 reps',
			'Barbell row · 2 of 3 · 8-10 reps',
			'DB floor press · 3 of 3 · 8-10 reps',
			'Barbell row · 3 of 3 · 8-10 reps'
		]);
	});

	it('the flow shows the same label while on row 1', async () => {
		const h = harness(week1);
		const flow = h.flow();
		await walkToBlock(flow, acc1);
		await flow.done();
		flow.advance();
		expect(flow.next).toBe('DB floor press · 2 of 3 · 8-10 reps');
	});

	it('the unequal tail, 3 press + 2 row: row 2 → "DB floor press · 3 of 3 · 8-10 reps" (rules out the label assuming a strict pair)', () => {
		const tail = logSteps(withSetCounts(week1, 3, 2));
		const at = tail.findIndex((s) => s.blockIndex === acc1 && s.prescriptionIndex === 1 && s.setIndex === 1);
		expect(nextLabel(tail, at)).toBe('DB floor press · 3 of 3 · 8-10 reps');
	});

	it('no rep range: week 7 Floor press 2 × 8 and Barbell row 2 × 8, row 1 → "Floor press · 2 of 2 · 8 reps" (rules out dropping the target without a range, or "8 bench presses" for a named lift)', () => {
		const steps7 = logSteps(week7);
		const rowOne = steps7.findIndex((s) => s.blockIndex === acc7 && s.prescriptionIndex === 1 && s.setIndex === 0);
		expect(nextLabel(steps7, rowOne)).toBe('Floor press · 2 of 2 · 8 reps');
	});

	it('a loaded set shows load × reps, ahead of the range: press at 50 and row at 95, row 1 → "DB floor press · 2 of 3 · 50 lb × 8", press 2 → "Barbell row · 2 of 3 · 95 lb × 8" (rules out the rep range, a load with no unit, or no load, on a loaded switch)', () => {
		const loaded = PlanSession.parse({
			...week1,
			blocks: week1.blocks.map((b, i) =>
				i === acc1 ? { ...b, prescriptions: b.prescriptions.map((p, j): Prescription => (p.kind === 'fixedSets' ? { ...p, load: j === 0 ? 50 : 95 } : p)) } : b
			)
		});
		const loadedSteps = logSteps(loaded);
		const at = loadedSteps.findIndex((s) => s.blockIndex === acc1);
		expect(nextLabel(loadedSteps, at - 1)).toBe('DB floor press 3 × 8-10 at 50 lb');
		expect(nextLabel(loadedSteps, at + 1)).toBe('DB floor press · 2 of 3 · 50 lb × 8');
		expect(nextLabel(loadedSteps, at + 2)).toBe('Barbell row · 2 of 3 · 95 lb × 8');
	});

	it('a set followed by the same lift keeps its short label: unmarked week 1 press 1 → "8-10 reps" (rules out naming the lift on every set)', () => {
		const plain = logSteps(week1Plain);
		expect(nextLabel(plain, plain.findIndex((s) => s.blockIndex === acc1))).toBe('8-10 reps');
	});
});
