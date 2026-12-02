import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import weekOne from '../../../../plan/week-01.json' with { type: 'json' };
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import { openLogStore } from './store.ts';

const week = PlanWeek.parse(weekOne);
const pressDay = week.find((s) => s.date === '2026-12-01')!;
const friday = week.find((s) => s.date === '2026-12-04')!;
let dbCount = 0;

async function open(session: PlanSession) {
	const store = openLogStore(`load-correction-${dbCount++}`);
	const flow = new LogFlow(session, {
		store: () => store,
		deviceId: () => 'device-1',
		recallRest: () => undefined,
		keepRest: () => {},
		saved: () => {},
		now: () => new Date('2026-12-01T16:00:00Z')
	});
	await flow.resume();
	return { flow, entries: async () => (await (await store).entries()).toSorted((a, b) => a.setIndex - b.setIndex).map((r) => [r.setIndex, r.load]) };
}

describe('correcting the prescribed weight on a loaded set (Dec 1 press 90 / 100 / 115)', () => {
	it('untouched, Done saves the prescribed 90', async () => {
		const { flow, entries } = await open(pressDay);
		expect(flow.step?.load).toBe(90);
		await flow.done();
		expect(await entries()).toEqual([[0, 90]]);
	});

	it('Heavier steps from the prescribed 90 to 95 and Done saves 95 (rules out starting from the empty bar, or saving the plan weight)', async () => {
		const { flow, entries } = await open(pressDay);
		flow.heavier();
		expect(flow.shownLoad).toBe(95);
		await flow.done();
		expect(await entries()).toEqual([[0, 95]]);
		expect(flow.saved?.load).toBe(95);
	});

	it('Lighter steps from 90 to 85 in 5 lb steps (rules out 2.5 or 10 lb steps)', async () => {
		const { flow, entries } = await open(pressDay);
		flow.lighter();
		expect(flow.shownLoad).toBe(85);
		flow.lighter();
		expect(flow.shownLoad).toBe(80);
		await flow.done();
		expect(await entries()).toEqual([[0, 80]]);
	});

	it('Lighter stops at 45 and never clears a prescribed weight (rules out the log-the-weight behaviour of clearing below the bar)', async () => {
		const { flow, entries } = await open(pressDay);
		for (let i = 0; i < 20; i++) flow.lighter();
		expect(flow.shownLoad).toBe(45);
		expect(flow.loadMissing).toBe(false);
		await flow.done();
		expect(await entries()).toEqual([[0, 45]]);
	});

	it('moving to the next set restores its prescribed 100, not the corrected 95 or 95 + 10 (rules out carrying a correction forward)', async () => {
		const { flow, entries } = await open(pressDay);
		flow.heavier();
		await flow.done();
		flow.advance();
		expect(flow.step?.setIndex).toBe(1);
		expect(flow.shownLoad).toBe(100);
		await flow.done();
		expect(await entries()).toEqual([[0, 95], [1, 100]]);
	});
});

describe('the log-the-weight single behaves as before (Dec 4 clean and jerk)', () => {
	it('starts empty with Done blocked; Heavier gives 45; Lighter at 45 clears it again; Skip moves on with nothing saved', async () => {
		const { flow, entries } = await open(friday);
		expect(flow.step?.enterLoad).toBe(true);
		expect(flow.shownLoad).toBeUndefined();
		expect(flow.loadMissing).toBe(true);
		flow.heavier();
		expect(flow.shownLoad).toBe(45);
		flow.lighter();
		expect(flow.shownLoad).toBeUndefined();
		flow.skip();
		expect(flow.step?.movement).toBe('deadlift');
		expect(await entries()).toEqual([]);
	});

	it('a typed load is saved as typed', async () => {
		const { flow, entries } = await open(friday);
		flow.load = 132.5;
		await flow.done();
		expect(await entries()).toEqual([[0, 132.5]]);
	});
});
