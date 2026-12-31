import 'fake-indexeddb/auto';
import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanSession, PlanWeek, type Prescription } from '#lib/domain/plan.ts';
import { withTimedHolds } from '../../../../scripts/fixtures/timed-holds.ts';
import { LogFlow } from './flow.svelte.ts';
import { markBlockDone } from './mark-done.ts';
import type { Rest } from './rest.ts';
import { holdFollows, logSteps, nextLabel } from './steps.ts';
import { openLogStore } from './store.ts';

// why: the coach's real week 2 with its holds as holdSets: an L-sit 4 x 15-20 s on Thursday, a rated plank 3 x 60 s alternating with v-ups on Tuesday
const week = withTimedHolds(PlanWeek.parse(JSON.parse(readFileSync('scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json', 'utf8'))));
const thursday = week.find((s) => s.date === '2026-12-10')!;
const tuesday = week.find((s) => s.date === '2026-12-08')!;
const only = (session: PlanSession, name: string, prescriptions?: Prescription[]) =>
	PlanSession.parse({ ...session, blocks: session.blocks.filter((b) => b.name === name).map((b) => (prescriptions ? { ...b, prescriptions } : b)) });
const lSitDay = only(thursday, 'L-sit');
const trunkDay = only(tuesday, 'Trunk');
const single = only(thursday, 'L-sit', [{ kind: 'holdSets', movement: 'l_sit', sets: 4, seconds: 15 }]);

let dbCount = 0;
function harness(session: PlanSession, past = false) {
	const store = openLogStore(`holds-${dbCount++}`);
	let now = Date.parse(`${session.date}T17:00:00Z`);
	let rest: Rest | undefined;
	const open = async () => {
		const flow = new LogFlow(session, {
			store: () => store,
			deviceId: () => 'device-1',
			recallRest: () => rest,
			keepRest: (next) => (rest = next),
			saved: () => {},
			now: () => new Date(now),
			past
		});
		await flow.resume();
		return flow;
	};
	return {
		store,
		open,
		wait: (seconds: number) => (now += seconds * 1000),
		now: () => now,
		held: async () => (await (await store).entries()).toSorted((a, b) => a.loggedAt.localeCompare(b.loggedAt)).map((r) => [r.setIndex, r.reps, r.seconds])
	};
}

describe('claim 4: Next previews a hold in seconds', () => {
	it('into the first hold "L-sit 4 × 15-20 s", then "15-20 s"; a single target reads "15 s" (rules out "L-sit 4 × 1", "1 rep" or "undefined")', () => {
		const steps = logSteps(thursday);
		const first = steps.findIndex((s) => s.movement === 'l_sit');
		expect(nextLabel(steps, first - 1)).toBe('L-sit 4 × 15-20 s');
		expect(nextLabel(steps, first)).toBe('15-20 s');
		expect(nextLabel(logSteps(single), 0)).toBe('15 s');
	});

	it('between alternating exercises it names the plank and its seconds (rules out a bare time with no movement)', () => {
		const steps = logSteps(trunkDay);
		expect(nextLabel(steps, 0)).toBe('Plank 3 × 60 s');
		expect(nextLabel(steps, 2)).toMatch(/^Plank.* · 60 s$/);
	});

	it('no step of a hold carries a rep target (rules out seconds shown beside "1 rep")', () => {
		for (const step of logSteps(single)) {
			expect(step.reps).toBeUndefined();
			expect(step.hold).toEqual({ seconds: 15 });
		}
	});
});

describe('claim 4: the hold clock saves what was measured', () => {
	it('Stop 12 s after the get-ready saves 12 s and starts the rest from then (rules out saving the target, counting the get-ready, or waiting for Done)', async () => {
		const h = harness(lSitDay);
		const flow = await h.open();
		expect(flow.seconds).toBe(15);
		flow.startHold();
		h.wait(22);
		await flow.stopHold();
		expect(await h.held()).toEqual([[0, 1, 12]]);
		expect(flow.saved?.seconds).toBe(12);
		expect(flow.restEndsAt).toBe(h.now() + 60_000);
	});

	it('Stop during the get-ready does nothing and the clock runs on (rules out saving a 0 s hold)', async () => {
		const h = harness(lSitDay);
		const flow = await h.open();
		flow.startHold();
		h.wait(9);
		await flow.stopHold();
		expect(flow.holdRun).toBeDefined();
		expect(await h.held()).toEqual([]);
	});

	it('Done and a second Start while the clock runs change nothing (rules out logging the target mid-hold, or restarting the count)', async () => {
		const h = harness(lSitDay);
		const flow = await h.open();
		flow.startHold();
		h.wait(15);
		flow.startHold();
		await flow.done();
		expect(await h.held()).toEqual([]);
		h.wait(3);
		await flow.stopHold();
		expect(await h.held()).toEqual([[0, 1, 8]]);
	});

	it('Reset saves nothing, leaves the target in the field and lets the hold start again (rules out Reset as another Stop)', async () => {
		const h = harness(lSitDay);
		const flow = await h.open();
		flow.startHold();
		h.wait(18);
		flow.resetHold();
		expect(flow.holdRun).toBeUndefined();
		expect([flow.saved, flow.seconds]).toEqual([undefined, 15]);
		expect(await h.held()).toEqual([]);
		flow.startHold();
		h.wait(30);
		await flow.holdEnded(20);
		expect(await h.held()).toEqual([[0, 1, 20]]);
	});

	it('Undo ends the rest and reopens the set; saving it again leaves one record (rules out a rest that runs on into the next hold, or keeping both)', async () => {
		const h = harness(lSitDay);
		const flow = await h.open();
		flow.startHold();
		h.wait(22);
		await flow.stopHold();
		h.wait(5);
		await flow.undo();
		expect([flow.index, flow.saved, flow.restEndsAt, flow.holdRun]).toEqual([0, undefined, undefined, undefined]);
		await flow.done();
		expect(await h.held()).toHaveLength(1);
	});

	it('on a past day Undo leaves the saved 16 s in the stepper to correct (rules out falling back to the target)', async () => {
		const h = harness(lSitDay, true);
		const flow = await h.open();
		flow.more();
		await flow.done();
		await flow.undo();
		expect(flow.seconds).toBe(16);
		flow.less();
		flow.less();
		await flow.done();
		expect(await h.held()).toEqual([[0, 1, 14]]);
	});

	it('after Undo the hold can be timed again, and the new time replaces the old (rules out a clock that runs once per set)', async () => {
		const h = harness(lSitDay);
		const flow = await h.open();
		flow.startHold();
		h.wait(22);
		await flow.stopHold();
		await flow.undo();
		flow.startHold();
		h.wait(28);
		await flow.stopHold();
		const live = (await (await h.store).entries()).filter((r) => !r.deletedAt);
		expect(live.map((r) => [r.reps, r.seconds])).toEqual([[1, 18]]);
	});

	it('the next hold starts from its own target, not the last measurement (rules out 12 s carried into set 2)', async () => {
		const h = harness(lSitDay);
		const flow = await h.open();
		flow.startHold();
		h.wait(22);
		await flow.stopHold();
		flow.advance();
		expect([flow.index, flow.seconds]).toEqual([1, 15]);
	});

	it('a rated plank is saved the moment it ends and takes its effort on the saved set, once in the record and still to sync (rules out a hold lost because its effort was never given, or an effort kept only on screen)', async () => {
		const h = harness(trunkDay);
		const flow = await h.open();
		await flow.done();
		flow.advance();
		expect(flow.step).toMatchObject({ movement: 'plank', rateEffort: true });
		flow.startHold();
		h.wait(70);
		await flow.holdEnded(60);
		expect(flow.saved).toMatchObject({ movement: 'plank', reps: 1, seconds: 60 });
		expect(flow.saved).not.toHaveProperty('rpe');
		await flow.amendHold({ rpe: 8 });
		const store = await h.store;
		const planks = (await store.entries()).filter((r) => r.movement === 'plank');
		expect(planks).toEqual([expect.objectContaining({ seconds: 60, rpe: 8 })]);
		expect(await store.pending(10)).toContainEqual(planks[0]);
	});
});

describe('claim 1: which rests run on into the next hold', () => {
	const weeks = globSync('{plan,head-coach/weeks,e2e/fixtures/plan,e2e/fixtures/coach/weeks}/week-*.json').map((file) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8'))));

	it('in every served week, exactly the rests between two sets of one hold do, and each has a rest to run (rules out a hold set left waiting for Start, or a new movement started by itself)', () => {
		let runsOn = 0;
		for (const session of weeks.flat()) {
			const steps = logSteps(session);
			for (const [i, step] of steps.entries()) {
				const next = steps[i + 1];
				const sameHold = step.hold !== undefined && next?.blockIndex === step.blockIndex && next.prescriptionIndex === step.prescriptionIndex;
				if (sameHold) expect(step.restSeconds, `${session.date} step ${i}`).toBeGreaterThanOrEqual(10);
				expect(holdFollows(steps, i), `${session.date} step ${i}`).toBe(sameHold);
				if (sameHold) runsOn++;
			}
		}
		expect(runsOn).toBeGreaterThanOrEqual(6);
	});

	it('an L-sit followed by a plank stops between them (rules out any hold after any hold)', () => {
		const pair = only(thursday, 'L-sit', [
			{ kind: 'holdSets', movement: 'l_sit', sets: 2, seconds: 15 },
			{ kind: 'holdSets', movement: 'plank', sets: 2, seconds: 45 }
		]);
		const steps = logSteps(pair);
		expect(steps.map((_, i) => holdFollows(steps, i))).toEqual([true, false, true, false]);
	});
});

describe('claim 4: a hold timed elsewhere', () => {
	it('Done with no clock saves the seconds in the stepper, and − and + move seconds (rules out logging the untouched target, or moving hidden reps)', async () => {
		const h = harness(lSitDay);
		const flow = await h.open();
		flow.more();
		flow.more();
		flow.less();
		await flow.done();
		expect(await h.held()).toEqual([[0, 1, 16]]);
	});

	it('a past day cannot be timed, today can (rules out a clock on a day that is over)', async () => {
		const past = await harness(lSitDay, true).open();
		expect(past.canTime).toBe(false);
		past.startHold();
		expect(past.holdRun).toBeUndefined();
		expect((await harness(lSitDay).open()).canTime).toBe(true);
	});

	it('a loaded hold keeps its load beside its seconds (rules out one replacing the other)', async () => {
		const h = harness(only(thursday, 'L-sit', [{ kind: 'holdSets', movement: 'plank', sets: 2, seconds: 45, load: 25 }]));
		const flow = await h.open();
		await flow.done();
		expect(flow.saved).toMatchObject({ load: 25, reps: 1, seconds: 45 });
	});
});

describe('claim 1: Mark done records the target seconds', () => {
	it('four L-sits at 15 s, the low end of 15-20 (rules out sets with no seconds, the high end, or a hold block left unmarked)', async () => {
		const h = harness(lSitDay);
		await markBlockDone(await h.store, lSitDay, 0, 'device-1', h.now());
		expect((await h.held()).toSorted()).toEqual([0, 1, 2, 3].map((i) => [i, 1, 15]));
	});
});
