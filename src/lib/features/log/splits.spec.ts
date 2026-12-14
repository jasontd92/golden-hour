import 'fake-indexeddb/auto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import { openLogStore } from './store.ts';
import { clockDigits, readSplit, readSplits, splitsFor, splitsText } from './session-step.ts';

const planned = readdirSync('plan')
	.filter((file) => /^week-\d+\.json$/.test(file))
	.flatMap((file) => PlanWeek.parse(JSON.parse(readFileSync(`plan/${file}`, 'utf8'))));
const withTest = (test: string) => planned.filter((s) => s.tests?.includes(test));
const mileTests = withTest('mile-time-trial');
const tenK = withTest('run-10k');
const fourHundreds = withTest('run-400m');
const longRun = planned.find((s) => s.id === 'evo5-w07-sat')!;
const t0 = Date.parse('2026-12-23T15:00:00Z');
let dbCount = 0;

function flowFor(session: PlanSession) {
	const store = openLogStore(`splits-${dbCount++}`);
	return () =>
		new LogFlow(session, {
			store: () => store,
			deviceId: () => 'device-1',
			recallRest: () => undefined,
			keepRest: () => {},
			saved: () => {},
			now: () => new Date(t0)
		});
}

async function onSessionStep(make: () => LogFlow): Promise<LogFlow> {
	const flow = make();
	await flow.resume();
	if (!flow.onSession) flow.finishEarly();
	expect(flow.onSession).toBe(true);
	return flow;
}

describe('which sessions ask for splits', () => {
	it('the plan has the Mile test in weeks 4 and 13, the 10k in week 12 and the 400 test in weeks 8 and 13 (guards the fixtures below)', () => {
		expect(mileTests.map((s) => s.id)).toEqual(['evo5-w04-wed', 'evo5-w13-thu']);
		expect(tenK.map((s) => s.id)).toEqual(['evo5-w12-sat']);
		expect(fourHundreds.map((s) => s.id)).toEqual(['evo5-w08-wed', 'evo5-w13-sat']);
	});

	it.each(fourHundreds.map((s) => [s.id, s] as const))("%s, a 400 test whose text asks to log the 200 split, takes exactly one split, 'First 200' (rules out no field for an asked-for split, or two 200 halves)", (_, session) => {
		const text = session.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : []))).join(' ');
		expect(text).toMatch(/(Record|Log) the 200 split/);
		expect(splitsFor(session)).toEqual(['First 200']);
	});

	it.each(mileTests.map((s) => [s.id, s] as const))('%s, a Mile test, takes Lap 1-4, one per 400 (rules out mile splits on a 4-lap test)', (_, session) => {
		expect(splitsFor(session)).toEqual(['Lap 1', 'Lap 2', 'Lap 3', 'Lap 4']);
	});

	it('the 10k takes Mile 1-6, one per whole mile (rules out lap labels or a count other than six)', () => {
		expect(splitsFor(tenK[0]!)).toEqual(['Mile 1', 'Mile 2', 'Mile 3', 'Mile 4', 'Mile 5', 'Mile 6']);
	});

	it('no other planned session asks for splits, every other run and test included (rules out splits on any run or any test)', () => {
		const others = planned.filter((s) => !mileTests.includes(s) && !tenK.includes(s) && !fourHundreds.includes(s));
		expect(others.length).toBeGreaterThan(50);
		expect(others.filter((s) => splitsFor(s).length > 0).map((s) => s.id)).toEqual([]);
	});
});

describe('reading a split', () => {
	it("typed digits format like the score: '131' becomes '1:31', '875' becomes '8:75' (rules out a field that needs the colon typed)", () => {
		expect(['131', '92', '1031', '875'].map(clockDigits)).toEqual(['1:31', '0:92', '10:31', '8:75']);
	});

	it('reads m:ss to seconds; a blank is no split, not zero (rules out a blank saved as 0:00)', () => {
		expect(['1:31', '0:45', '7:02', '59:59', ' 1:31 '].map(readSplit)).toEqual([91, 45, 422, 3599, 91]);
		expect(['', '  '].map(readSplit)).toEqual([undefined, undefined]);
	});

	it("refuses an impossible clock: '8:75', '0:00', '60:00', bare digits, letters (rules out 8:75 read as 9:15 or a zero split)", () => {
		expect(['8:75', '0:00', '60:00', '131', 'abc', '1:3', '-1:30'].map(readSplit)).toEqual(Array(7).fill('invalid'));
	});

	it('keeps each split in its place with null for a blank, so lap 3 stays lap 3 (rules out compacting blanks away)', () => {
		expect(readSplits(['1:31', '', '1:30', '1:24'])).toEqual([91, null, 90, 84]);
		expect(readSplits(['', '', '', '1:24'])).toEqual([null, null, null, 84]);
	});

	it('all blank is no splits at all; one bad split spoils the set (rules out saving [null, null, null, null] or dropping the bad one)', () => {
		expect(readSplits(['', '', '', ''])).toBeUndefined();
		expect(readSplits(['1:31', '8:75', '', ''])).toBe('invalid');
	});

	it('shows saved splits back as m:ss, blank for a missing one', () => {
		expect(splitsText([91, null, 90, 84])).toEqual(['1:31', '', '1:30', '1:24']);
	});
});

describe('LogFlow with splits', () => {
	const mile = mileTests[0]!;

	it('the Mile saves its four splits as seconds on the session log and shows them again after reopening (rules out splits lost on save or reload)', async () => {
		const make = flowFor(mile);
		const flow = await onSessionStep(make);
		expect(flow.splitLabels).toEqual(['Lap 1', 'Lap 2', 'Lap 3', 'Lap 4']);
		flow.splits = ['1:31', '1:32', '1:30', '1:24'];
		flow.sessionRpe = 9;
		await flow.done();
		expect(flow.savedSession).toMatchObject({ rpe: 9, splits: [91, 92, 90, 84] });

		const reopened = await onSessionStep(make);
		expect(reopened.savedSession?.splits).toEqual([91, 92, 90, 84]);
		expect(reopened.splits).toEqual(['1:31', '1:32', '1:30', '1:24']);
	});

	it('blank laps are allowed and stored as null in place (rules out a required field per lap)', async () => {
		const flow = await onSessionStep(flowFor(mile));
		flow.splits = ['1:31', '', '', '1:24'];
		flow.sessionRpe = 9;
		await flow.done();
		expect(flow.savedSession?.splits).toEqual([91, null, null, 84]);
	});

	it('with no split typed, the log has no splits key (rules out an all-null array)', async () => {
		const flow = await onSessionStep(flowFor(mile));
		flow.sessionRpe = 8;
		await flow.done();
		expect(flow.savedSession).toBeDefined();
		expect(flow.savedSession).not.toHaveProperty('splits');
	});

	it("an invalid split ('8:75') holds the save until it is fixed (rules out saving a bad split or silently dropping it)", async () => {
		const flow = await onSessionStep(flowFor(mile));
		flow.sessionRpe = 9;
		flow.splits = ['1:31', '8:75', '', ''];
		expect(flow.splitInvalid(1)).toBe(true);
		expect(flow.splitInvalid(0)).toBe(false);
		expect(flow.splitsInvalid).toBe(true);
		await flow.done();
		expect(flow.savedSession).toBeUndefined();
		flow.splits = ['1:31', '1:35', '', ''];
		expect(flow.splitsInvalid).toBe(false);
		await flow.done();
		expect(flow.savedSession?.splits).toEqual([91, 95, null, null]);
	});

	it('the 10k saves six mile splits', async () => {
		const flow = await onSessionStep(flowFor(tenK[0]!));
		flow.splits = ['7:02', '7:05', '7:01', '6:58', '7:00', '6:45'];
		flow.sessionRpe = 9;
		await flow.done();
		expect(flow.savedSession?.splits).toEqual([422, 425, 421, 418, 420, 405]);
	});

	it("the 400 test saves its one 200 split: '35' typed is 0:35, stored as [35], shown again on reopening (rules out the 400 dropping its split)", async () => {
		const make = flowFor(fourHundreds[0]!);
		const flow = await onSessionStep(make);
		expect(flow.splitLabels).toEqual(['First 200']);
		expect(flow.splits).toEqual(['']);
		flow.splits = [clockDigits('35')];
		flow.sessionRpe = 10;
		await flow.done();
		expect(flow.savedSession?.splits).toEqual([35]);
		expect((await onSessionStep(make)).splits).toEqual(['0:35']);
	});

	it('splits set directly on a flow whose session asks for none are not saved, and a bad one there does not hold the save (rules out reading splits on every save)', async () => {
		const valid = await onSessionStep(flowFor(longRun));
		valid.splits = ['1:31', '1:32'];
		valid.sessionRpe = 4;
		await valid.done();
		expect(valid.savedSession).toBeDefined();
		expect(valid.savedSession).not.toHaveProperty('splits');

		const invalid = await onSessionStep(flowFor(longRun));
		invalid.splits = ['8:75'];
		invalid.sessionRpe = 4;
		await invalid.done();
		expect(invalid.savedSession).toBeDefined();
		expect(invalid.savedSession).not.toHaveProperty('splits');
	});

	it('a session with no split test has no split fields and saves no splits key (rules out a stray splits key or fields on every run)', async () => {
		const flow = await onSessionStep(flowFor(longRun));
		expect(flow.splitLabels).toEqual([]);
		expect(flow.splits).toEqual([]);
		flow.sessionRpe = 4;
		await flow.done();
		expect(flow.savedSession).toBeDefined();
		expect(flow.savedSession).not.toHaveProperty('splits');
	});
});
