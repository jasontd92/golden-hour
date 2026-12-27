import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { addDays } from '#lib/domain/calendar.ts';
import type { DecisionRecord } from '#lib/domain/coach-updates.ts';
import { isTimeOffRecord, type AnyRecord } from '#lib/domain/log.ts';
import { timeOffOn } from '#lib/domain/time-off.ts';
import { readLivePlan } from './coach-tick.ts';
import { blockWeek, dayOf, daysAs, inputOn, inTheEvening, makeScratch, mondayOf, night, startBlock, stay, weekNumbers, withTraining, writtenWeeks, type Kind } from './fixtures/coach-nights.ts';
import { judge } from './fixtures/coach-stand-in.ts';
import { aheadSections, testsOf } from './head-coach/outline.ts';

// why: what an outline does as nights pass and the athlete changes a trip. Every night is the tick's own, over files and the log the night before left; only the model is a stand-in. Records change as the app changes them: Remove sets deletedAt, Change writes a new end, Change to home is a later stay at home. All trips are invented
vi.mock('./head-coach/gateway.ts', async () => (await import('./fixtures/coach-stand-in.ts')).gateway);

const repo = process.cwd();
let scratch: string;
beforeAll(() => {
	scratch = makeScratch();
	process.chdir(scratch);
});
afterAll(() => {
	process.chdir(repo);
	rmSync(scratch, { recursive: true, force: true });
});

const revised = (record: AnyRecord, change: object) => ({ ...record, ...change, revision: 2 }) as AnyRecord;
const removed = (record: AnyRecord, on: string) => revised(record, { deletedAt: inTheEvening(on) });
const recWeeks = [8, 10];

interface Shape {
	name: string;
	kind: Kind;
	last: number;
}
const shapes: Shape[] = [
	{ name: 'outdoors Monday to Saturday', kind: 'outdoor', last: 5 },
	{ name: 'outdoors Monday to Thursday', kind: 'outdoor', last: 3 },
	{ name: 'off Monday to Saturday', kind: 'off', last: 5 },
	{ name: 'off Monday to Thursday', kind: 'off', last: 3 }
];

type Given = NonNullable<DecisionRecord['outline']>;
const outlinesIn = (log: readonly DecisionRecord[]) => log.flatMap((r) => (r.outline ? [r.outline] : []));
// why: asked on the Tuesday of the week before, then the Friday that writes week n, then the night before the change is told
async function setUp(n: number, trip: AnyRecord, told: string): Promise<{ log: DecisionRecord[]; outline: Given } | undefined> {
	startBlock(n - 1);
	judge.take = 'next';
	const log: DecisionRecord[] = [];
	for (const today of new Set([dayOf(n - 1, 1), dayOf(n - 1, 4), told])) if (today <= told) await night(today, withTraining(today, [trip]), log);
	const [outline] = outlinesIn(log);
	return outline && { log, outline };
}
// why: what a write of any week still ahead would be told of this one outline, and which of the tests it moved such a week would be asked for
function reach(today: string, records: readonly AnyRecord[], log: readonly DecisionRecord[], outline: Given) {
	const input = inputOn(today, records, log);
	const told = weekNumbers.filter((w) => mondayOf(w) > today).map((w) => aheadSections(input, w)).join('\n');
	return {
		intents: outline.weeks.filter((w) => told.includes(w.intent)).map((w) => w.week),
		tests: outline.tests.filter((t) => t.to !== null && testsOf(input, t.to, mondayOf(t.to)).some((p) => p.ids.includes(t.id))).map((t) => `${t.id} in week ${t.to}`)
	};
}
const nothing = JSON.stringify({ intents: [], tests: [] });

describe('claim 2: a trip cancelled before its week begins never comes back', () => {
	const cancelled = shapes.flatMap((shape) => (shape.kind === 'off' ? ['removed' as const] : ['removed' as const, 'changed to home' as const]).map((end) => [shape.name, end, shape] as const));
	it.each(cancelled)('%s, %s on the Wednesday, Saturday or Sunday before, in every week: on every night to that Saturday no line of its outline reaches a write, and its tests are asked for only where the block plan has them (rules out an outline that lapses until Monday and then stands again because the week has begun)', async (_name, end, shape) => {
		const wrong: string[] = [];
		let [outlined, moved] = [0, 0];
		for (const n of weekNumbers.slice(1)) {
			// why: every day set to home strands a rec-center test, which is a loss of its own
			if (end === 'changed to home' && recWeeks.includes(n)) continue;
			for (const day of [2, 5, 6]) {
				const on = dayOf(n - 1, day);
				const trip = daysAs(dayOf(n, 0), dayOf(n, shape.last), shape.kind);
				const start = await setUp(n, trip, on);
				if (!start) continue;
				outlined++;
				moved += start.outline.tests.length;
				const after = end === 'removed' ? [removed(trip, on)] : [trip, stay(dayOf(n, 0), dayOf(n, shape.last), 'home', inTheEvening(on))];
				const back: string[] = [];
				for (let today = addDays(on, 1); today <= dayOf(n, 5); today = addDays(today, 1)) {
					const records = withTraining(today, after);
					const states = [reach(today, records, start.log, start.outline)];
					await night(today, records, start.log);
					states.push(reach(today, records, start.log, start.outline));
					back.push(...states.map((s) => JSON.stringify(s)).filter((s) => s !== nothing).map((s) => `the night of ${today}: ${s}`));
				}
				if (back.length > 0) wrong.push(`week ${n}, ended ${on}: ${back.length} times, first ${back[0]}`);
				const live = readLivePlan().plan.filter((s) => s.week === n).flatMap((s) => s.tests ?? []);
				const missing = blockWeek(n).flatMap((s) => s.tests ?? []).filter((id) => !live.includes(id));
				if (missing.length > 0) wrong.push(`week ${n}, ended ${on}: no longer holds ${missing.join()}`);
			}
		}
		expect(outlined).toBeGreaterThan(15);
		if (shape.last === 5) expect(moved).toBeGreaterThan(20);
		expect(wrong.slice(0, 5)).toEqual([]);
	}, 60_000);

	it('removed on the Wednesday before, and then every day of that week marked off once it has begun: the outline of the trip stays gone (rules out taking the new days off for the trip that was cancelled)', async () => {
		const wrong: string[] = [];
		let outlined = 0;
		for (const n of weekNumbers.slice(1)) {
			const trip = daysAs(dayOf(n, 0), dayOf(n, 5), 'outdoor');
			const on = dayOf(n - 1, 2);
			const start = await setUp(n, trip, on);
			if (!start) continue;
			outlined++;
			for (const today of [dayOf(n - 1, 4), dayOf(n, 0), dayOf(n, 1), dayOf(n, 3)]) {
				const records = withTraining(today, [removed(trip, on), ...(today > dayOf(n, 0) ? [daysAs(dayOf(n, 0), dayOf(n, 5), 'off', inTheEvening(dayOf(n, 0)))] : [])]);
				await night(today, records, start.log);
				const left = JSON.stringify(reach(today, records, start.log, start.outline));
				if (left !== nothing) wrong.push(`week ${n}, the night of ${today}: ${left}`);
			}
		}
		expect(outlined).toBeGreaterThan(8);
		expect(wrong.slice(0, 5)).toEqual([]);
	}, 60_000);
});

describe('claim 2: a trip that ends and is set again exactly as before is a new question', () => {
	it('cancelled on the Tuesday of the week before and set again on the Wednesday, in every week: its end is logged once, it is asked about again, and the new outline alone stands, still so when the trip is cut short in its week (rules out a trip settled for good by its first outline, an end that also ends the second, or the first one\'s moves coming back)', async () => {
		const wrong: string[] = [];
		let [outlined, moved] = [0, 0];
		for (const n of weekNumbers.slice(1, 11)) {
			const trip = () => daysAs(dayOf(n, 0), dayOf(n, 5), 'outdoor');
			const first = trip();
			const start = await setUp(n, first, dayOf(n - 1, 1));
			if (!start) continue;
			outlined++;
			// why: a different week for each test the second time, so the two outlines cannot be taken for one another
			judge.take = 'last';
			const again = trip();
			const gone = removed(first, dayOf(n - 1, 1));
			const cut = revised(again, { to: dayOf(n, 1) });
			const nights: [string, AnyRecord[]][] = [[dayOf(n - 1, 2), [gone]], [dayOf(n - 1, 3), [gone, again]], [dayOf(n - 1, 4), [gone, again]], [dayOf(n, 0), [gone, again]], [dayOf(n, 1), [gone, again]], [dayOf(n, 3), [gone, cut]]];
			for (const [today, trips] of nights) {
				const records = withTraining(today, trips);
				await night(today, records, start.log);
				const outlines = outlinesIn(start.log);
				const second = outlines[1];
				if (today === dayOf(n - 1, 2)) {
					if (second) wrong.push(`week ${n}: asked about a cancelled trip`);
					continue;
				}
				if (!second || outlines.length !== 2) {
					wrong.push(`week ${n}, the night of ${today}: ${outlines.length} outlines`);
					continue;
				}
				if (today === dayOf(n - 1, 3)) moved += second.tests.length;
				const now = reach(today, records, start.log, second);
				if (!now.intents.includes(n + 1) || now.tests.length !== second.tests.length) wrong.push(`week ${n}, the night of ${today}: the new outline reaches only ${JSON.stringify(now)}`);
				const old = reach(today, records, start.log, { ...start.outline, tests: start.outline.tests.filter((t) => !second.tests.some((s) => s.id === t.id && s.to === t.to)) });
				if (JSON.stringify(old) !== nothing) wrong.push(`week ${n}, the night of ${today}: the first outline still reaches ${JSON.stringify(old)}`);
			}
			const ends = start.log.filter((r) => r.action === 'outline-ended').map((r) => r.today);
			if (ends.join() !== dayOf(n - 1, 2)) wrong.push(`week ${n}: ended on ${ends.join() || 'no night'}`);
		}
		expect(outlined).toBeGreaterThan(7);
		expect(moved).toBeGreaterThan(5);
		expect(wrong.slice(0, 5)).toEqual([]);
	}, 60_000);
});

describe('claim 2: once the week has begun, a trip cut short or a day off added changes nothing', () => {
	type Change = (trip: AnyRecord, n: number, day: number) => AnyRecord[];
	const cutShort: Change = (trip, n, day) => [day === 0 ? removed(trip, dayOf(n, 0)) : revised(trip, { to: dayOf(n, day - 1) })];
	const dayOff: Change = (trip, n, day) => [trip, daysAs(dayOf(n, day + 1), dayOf(n, day + 1), 'off', inTheEvening(dayOf(n, day)))];
	const home: Shape = { name: 'set to home Monday to Saturday, where the test needs the rec center', kind: 'home', last: 5 };
	const changes: [string, string, Shape, Change][] = [...shapes, home].flatMap((shape): [string, string, Shape, Change][] => [[shape.name, 'cut short', shape, cutShort], ...(shape.kind === 'off' ? [] : [[shape.name, 'with a day off added', shape, dayOff] as [string, string, Shape, Change]])]);
	it.each(changes)('%s, %s on Monday, Tuesday or Thursday of its week, in every week: every night to that Saturday the outline still reaches the next write, each of its tests is in its new week, or in this one if its own day came after all, never both or neither, and nothing new is asked (rules out an outline that ends when the days left are rewritten at home, or because a week off was never written)', async (_name, _how, shape, change) => {
		const wrong: string[] = [];
		let outlined = 0;
		for (const n of shape === home ? recWeeks : weekNumbers.slice(1, 12))
			for (const day of [0, 1, 3]) {
				const told = dayOf(n, day);
				const trip = daysAs(dayOf(n, 0), dayOf(n, shape.last), shape.kind);
				const start = await setUp(n, trip, told);
				if (!start) continue;
				outlined++;
				const before = reach(told, withTraining(told, [trip]), start.log, start.outline);
				if (!before.intents.includes(n + 1)) wrong.push(`week ${n}: the outline does not reach week ${n + 1} even before the change`);
				const asked = outlinesIn(start.log).length;
				const lost: string[] = [];
				for (let today = addDays(told, 1); today <= dayOf(n, 5); today = addDays(today, 1)) {
					const records = withTraining(today, change(trip, n, day));
					await night(today, records, start.log);
					const now = reach(today, records, start.log, start.outline);
					// why: a week off that nobody wrote still shows the block plan, so an athlete back early may do a test on its own day; the file then holds it, and it must not be asked for twice
					const done = (writtenWeeks().get(n) ?? []).filter((s) => !timeOffOn(records.filter(isTimeOffRecord), s.date)).flatMap((s) => s.tests ?? []);
					const settled = start.outline.tests.every((t) => now.tests.includes(`${t.id} in week ${t.to}`) !== done.includes(t.id));
					if (now.intents.join() !== before.intents.join() || !settled) lost.push(`the night of ${today}: ${JSON.stringify(now)}, was ${JSON.stringify(before)}; week ${n} holds ${done.join() || 'none'}`);
				}
				if (lost.length > 0) wrong.push(`week ${n}, changed ${told}: ${lost[0]}`);
				if (outlinesIn(start.log).length !== asked) wrong.push(`week ${n}, changed ${told}: asked again`);
			}
		expect(outlined).toBeGreaterThan(shape === home ? 5 : 15);
		expect(wrong.slice(0, 5)).toEqual([]);
	}, 60_000);
});
