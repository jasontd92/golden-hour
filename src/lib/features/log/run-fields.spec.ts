import 'fake-indexeddb/auto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanSession, PlanWeek } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import { openLogStore } from './store.ts';
import { asksForRun, durationDigits, durationText, paceText, readDistance, readDuration, readRun } from './session-step.ts';

const planned = readdirSync('plan')
	.filter((file) => /^week-\d+\.json$/.test(file))
	.flatMap((file) => PlanWeek.parse(JSON.parse(readFileSync(`plan/${file}`, 'utf8'))));
const byId = (id: string) => planned.find((s) => s.id === id)!;
const t0 = Date.parse('2027-01-16T15:00:00Z');
let dbCount = 0;

function flowFor(session: PlanSession, name = `run-fields-${dbCount++}`) {
	const store = openLogStore(name);
	return {
		store,
		flow: () =>
			new LogFlow(session, {
				store: () => store,
				deviceId: () => 'device-1',
				recallRest: () => undefined,
				keepRest: () => {},
				saved: () => {},
				now: () => new Date(t0)
			})
	};
}

describe('asksForRun, which sessions take distance and time', () => {
	it.each(['evo5-w07-sat', 'evo5-w07-tue', 'evo5-w07-wed', 'evo5-w07-thu', 'evo5-w01-wed'])('%s, a run the plan asks to log, takes them', (id) => {
		expect(asksForRun(byId(id))).toBe(true);
	});

	it.each(['evo5-w07-fri', 'evo5-w13-mon'])('%s, a day without a run block, does not (rules out run fields on lifting or metcon days)', (id) => {
		expect(byId(id).blocks.some((b) => b.kind === 'conditioning')).toBe(false);
		expect(asksForRun(byId(id))).toBe(false);
	});

	it('a timed run test takes its time as the score, not as run fields (rules out two time fields on one step)', () => {
		const test = planned.find((s) => s.title === 'Mile test')!;
		expect(asksForRun(test)).toBe(false);
	});
});

describe('reading the run fields', () => {
	it('reads miles to two decimals and refuses anything else', () => {
		expect(['', ' '].map(readDistance)).toEqual([undefined, undefined]);
		expect(['5', '5.5', '5.', '13.11', '0.25'].map(readDistance)).toEqual([5, 5.5, 5, 13.11, 0.25]);
		expect(['0', '0.0', '5.123', 'abc', '-1', '1,5', '201'].map(readDistance)).toEqual(Array(7).fill('invalid'));
	});

	it('reads m:ss and h:mm:ss and refuses impossible clocks', () => {
		expect(['54:30', '1:03:12', '63:12', '0:45'].map(readDuration)).toEqual([3270, 3792, 3792, 45]);
		expect(['', '0:00', '54:60', '1:60:00', '54', '5430', ':30'].map(readDuration)).toEqual([undefined, ...Array(6).fill('invalid')]);
	});

	it('types digits into a clock, as m:ss up to four digits and h:mm:ss past that', () => {
		expect(['5', '54', '543', '5430', '10312', '010312', '1:03:12', 'a5b'].map(durationDigits)).toEqual(['0:05', '0:54', '5:43', '54:30', '1:03:12', '1:03:12', '1:03:12', '0:05']);
	});

	it('computes pace in min/mi only when both are known', () => {
		expect(paceText({ distanceMi: 5.5, seconds: 3270 })).toBe('9:55');
		expect(paceText({ distanceMi: 6, seconds: 3792 })).toBe('10:32');
		expect(paceText({ distanceMi: 5.5 })).toBeUndefined();
		expect(paceText({ seconds: 3270 })).toBeUndefined();
		expect(durationText(3792)).toBe('1:03:12');
	});

	it('a run is optional, either half alone is a run, and a bad half spoils it', () => {
		expect(readRun('', '')).toBeUndefined();
		expect(readRun('5.5', '')).toEqual({ distanceMi: 5.5 });
		expect(readRun('', '54:30')).toEqual({ seconds: 3270 });
		expect(readRun('5.5', '54:60')).toBe('invalid');
	});
});

describe('LogFlow with run fields', () => {
	const longRun = byId('evo5-w07-sat');

	it('saves distance and seconds on the session record and shows them again after reopening', async () => {
		const h = flowFor(longRun);
		const flow = h.flow();
		await flow.resume();
		expect(flow.onSession).toBe(true);
		expect(flow.asksForRun).toBe(true);
		flow.distance = '6.5';
		flow.duration = '1:04:21';
		flow.sessionRpe = 4;
		await flow.done();
		expect(flow.savedSession).toMatchObject({ rpe: 4, run: { distanceMi: 6.5, seconds: 3861 } });

		const reopened = h.flow();
		await reopened.resume();
		expect(reopened.savedSession?.run).toEqual({ distanceMi: 6.5, seconds: 3861 });
		expect([reopened.distance, reopened.duration]).toEqual(['6.5', '1:04:21']);
	});

	it('saves with RPE alone, with no run key (a GPS-less run is still loggable)', async () => {
		const h = flowFor(longRun);
		const flow = h.flow();
		await flow.resume();
		flow.sessionRpe = 3;
		await flow.done();
		expect(flow.savedSession).toBeDefined();
		expect(flow.savedSession).not.toHaveProperty('run');
	});

	it('refuses to save a bad distance or time until it is fixed', async () => {
		const h = flowFor(longRun);
		const flow = h.flow();
		await flow.resume();
		flow.sessionRpe = 4;
		flow.distance = '5.555';
		expect(flow.distanceInvalid).toBe(true);
		await flow.done();
		expect(flow.savedSession).toBeUndefined();
		flow.distance = '5.5';
		flow.duration = '54:99';
		expect(flow.durationInvalid).toBe(true);
		await flow.done();
		expect(flow.savedSession).toBeUndefined();
		flow.duration = '54:30';
		await flow.done();
		expect(flow.savedSession?.run).toEqual({ distanceMi: 5.5, seconds: 3270 });
	});

	it('a note added after saving keeps the run', async () => {
		const h = flowFor(longRun);
		const flow = h.flow();
		await flow.resume();
		flow.sessionRpe = 4;
		flow.distance = '6';
		await flow.done();
		flow.note = 'windy';
		await flow.saveNote();
		expect(flow.savedSession).toMatchObject({ note: 'windy', run: { distanceMi: 6 }, revision: 2 });
	});

	it('a session without a run block never stores run fields, whatever was typed (rules out a stray run on a lifting day)', async () => {
		const lifting = byId('evo5-w13-mon');
		const h = flowFor(lifting);
		const flow = h.flow();
		await flow.resume();
		flow.finishEarly();
		expect(flow.asksForRun).toBe(false);
		flow.distance = '3';
		flow.duration = '30:00';
		flow.sessionRpe = 6;
		await flow.done();
		expect(flow.savedSession).toBeDefined();
		expect(flow.savedSession).not.toHaveProperty('run');
	});
});
