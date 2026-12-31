import 'fake-indexeddb/auto';
import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LogRecord } from '#lib/domain/log.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { newLogEntry } from './entry.ts';
import { LogFlow } from './flow.svelte.ts';
import { markBlockDone } from './mark-done.ts';
import type { PieceProgress } from './pieces.ts';
import type { Rest } from './rest.ts';
import { canSkip, isAt, stepTitle, type LogStep } from './steps.ts';
import { openLogStore } from './store.ts';

// why: the frozen weeks, so what the coach writes next cannot change these
const sessions = globSync('e2e/fixtures/{plan,coach/weeks}/week-*.json')
	.sort()
	.flatMap((file) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8'))).map((session) => ({ file, session })));
// why: a coach week replaces the plan week of the same number, as the app serves it; "coach" sorts first
const on = (date: string): PlanSession => {
	const [found] = sessions.filter(({ session }) => session.date === date).toSorted((a, b) => a.file.localeCompare(b.file));
	if (!found) throw new Error(`no frozen session on ${date}`);
	return found.session;
};
const cleansRowsPullUpsLSit = on('2026-12-24');
const coupletDay = on('2026-12-25');
const typedWeightDay =on('2026-12-10');

const blockNamed = (session: PlanSession, name: RegExp): number => {
	const index = session.blocks.findIndex((b) => name.test(b.name));
	if (index === -1) throw new Error(`no block ${String(name)} on ${session.date}`);
	return index;
};

let dbCount = 0;
function device(session: PlanSession, past = false) {
	const store = openLogStore(`logged-once-${dbCount++}`);
	let now = Date.parse(`${session.date}T16:00:00Z`);
	let rest: Rest | undefined;
	let progress: PieceProgress | undefined;
	return {
		pass: (seconds: number) => void (now += seconds * 1000),
		mark: async (blockIndex: number) => markBlockDone(await store, session, blockIndex, 'device-1', now),
		unmark: async (ids: string[]) => {
			for (const id of ids) await (await store).undo(id);
		},
		record: async (step: LogStep) => {
			const { blockIndex, prescriptionIndex, setIndex, movement, hold } = step;
			const set = { sessionId: session.id, sessionDate: session.date, blockIndex, prescriptionIndex, setIndex, movement, reps: step.reps ?? 1, ...(hold ? { seconds: hold.seconds } : {}) };
			await (await store).save(newLogEntry(set, 'device-1', new Date(now)));
		},
		records: async (): Promise<LogRecord[]> => (await store).entries(),
		// why: each open is a page load over the same log and the same kept place
		open: async () => {
			const flow = new LogFlow(session, {
				store: () => store,
				deviceId: () => 'device-1',
				recallRest: () => rest,
				keepRest: (next) => (rest = next),
				saved: () => {},
				now: () => new Date(now),
				past,
				recallPieces: () => progress,
				keepPieces: (next) => (progress = structuredClone(next))
			});
			await flow.resume();
			return flow;
		}
	};
}
type Device = ReturnType<typeof device>;

const at = (step: LogStep) => `${step.blockIndex}.${step.prescriptionIndex} ${stepTitle(step)}`;
const place = (flow: LogFlow) => (flow.piece ? flow.piece.name : flow.step ? at(flow.step) : 'Session');
const setBlocks = (flow: LogFlow) => [...new Set(flow.steps.map((s) => s.blockIndex))];
const subsets = <T>(items: T[]): T[][] => items.reduce<T[][]>((all, item) => [...all, ...all.map((some) => [...some, item])], [[]]);

async function logSet(flow: LogFlow): Promise<void> {
	if (flow.loadMissing) flow.load = 100;
	await flow.done();
	expect(flow.saved).toBeDefined();
}

interface Stop {
	at: string;
	next: string | undefined;
	step: LogStep | undefined;
	setNext: boolean;
	waits: boolean;
}

async function walk(flow: LogFlow, until = 'Session'): Promise<Stop[]> {
	const stops: Stop[] = [];
	for (let i = 0; i < 120 && place(flow) !== until; i++) {
		const step = flow.piece ? undefined : flow.step;
		const here = place(flow);
		if (step) await logSet(flow);
		stops.push({ at: here, next: flow.next, step, setNext: flow.setNext, waits: flow.waitsForStart });
		if (step) flow.advance();
		else flow.passPiece();
	}
	expect(place(flow)).toBe(until);
	return stops;
}

const doubles = (records: LogRecord[]) => records.filter((r, i) => records.findIndex((other) => isAt(other, r)) !== i);
const expectedStops = (flow: LogFlow, records: LogRecord[]) =>
	[...flow.steps, undefined].flatMap((step, i) => [...flow.pieces.filter((p) => p.before === i).map((p) => p.name), ...(step && !records.some((r) => isAt(r, step)) ? [at(step)] : [])]);

describe('a recorded set is not offered or saved again', () => {
	it.each([false, true])('every frozen session, every combination of blocks marked done (past day: %s): the walk stops at each open set, setup and timer once, in plan order, and leaves one record per set; with nothing marked it stops everywhere (rules out stopping on a marked block, skipping only one block, or dropping the work between blocks)', async (past) => {
		const wrong: string[] = [];
		let marked = 0;
		let unmarked = 0;
		for (const { session } of sessions) {
			for (const blocks of subsets(setBlocks(await device(session, past).open()))) {
				const d = device(session, past);
				for (const block of blocks) await d.mark(block);
				const before = await d.records();
				const flow = await d.open();
				const lastRecorded = flow.steps.findLastIndex((step) => before.some((r) => isAt(r, step)));
				const open = flow.steps.map((step, i) => ({ step, i })).filter(({ step }) => !before.some((r) => isAt(r, step)));
				// why: from the record alone, a skippable set before a recorded one reads as skipped, and timed work before the last recorded set reads as done
				if (blocks.length > 0 && (open.length === 0 || open.some(({ step, i }) => canSkip(step) && i < lastRecorded))) continue;
				if (blocks.length > 0) marked++;
				else unmarked++;
				const want = expectedStops(flow, before);
				const got = (await walk(flow)).map((s) => s.at);
				const records = await d.records();
				if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${session.date} marked ${blocks.join()}: ${got.join(' | ')} instead of ${want.join(' | ')}`);
				if (doubles(records).length > 0 || records.length !== flow.steps.length) wrong.push(`${session.date} marked ${blocks.join()}: ${records.length} records for ${flow.steps.length} sets`);
			}
		}
		expect(wrong).toEqual([]);
		expect(unmarked).toBe(sessions.length);
		expect(marked).toBeGreaterThan(80);
	});

	it('every frozen session, every second set already on record: only the others are offered, and each set ends with one record (rules out a skip that works block by block)', async () => {
		let walked = 0;
		for (const { session } of sessions) {
			const d = device(session);
			const { steps } = await d.open();
			if (steps.length < 2 || steps.some(canSkip)) continue;
			for (const step of steps.filter((_, i) => i % 2 === 1)) await d.record(step);
			const offered = (await walk(await d.open())).flatMap((s) => (s.step ? [at(s.step)] : []));
			expect(offered, session.date).toEqual(steps.filter((_, i) => i % 2 === 0).map(at));
			expect(doubles(await d.records()), session.date).toEqual([]);
			walked++;
		}
		expect(walked).toBeGreaterThan(30);
	});

	it('Dec 24, rows marked: Undo on the last clean reopens that clean, and saving it again still goes on to the pull-ups (rules out Undo forgetting what is on record)', async () => {
		const d = device(cleansRowsPullUpsLSit);
		const rows = blockNamed(cleansRowsPullUpsLSit, /row/i);
		await d.mark(rows);
		const flow = await d.open();
		const lastBefore = flow.steps.findLast((s) => s.blockIndex < rows)!;
		await walk(flow, at(lastBefore));
		await logSet(flow);
		await flow.undo();
		expect(place(flow)).toBe(at(lastBefore));
		await logSet(flow);
		flow.advance();
		expect(flow.step?.blockIndex).toBeGreaterThan(rows);
		expect(doubles(await d.records())).toEqual([]);
	});

	it('Dec 24, rows marked and then unmarked on Today: the log offers them again (rules out a block that stays hidden once marked)', async () => {
		const d = device(cleansRowsPullUpsLSit);
		const rows = blockNamed(cleansRowsPullUpsLSit, /row/i);
		await d.unmark(await d.mark(rows));
		const flow = await d.open();
		const stops = await walk(flow);
		expect(stops.filter((s) => s.step?.blockIndex === rows)).toHaveLength(flow.steps.filter((s) => s.blockIndex === rows).length);
	});
});

describe('Next and the end of the rest speak of the step that comes', () => {
	it('Dec 24, by which blocks are marked: after the last clean, what Next says, whether it is a set, and whether it waits for Start (rules out a label or a "Work" for the marked block)', async () => {
		const [rows, pullUps, lSit] = [/row/i, /pull-up/i, /L-sit/i].map((name) => blockNamed(cleansRowsPullUpsLSit, name)) as [number, number, number];
		const afterCleans = async (marked: number[]) => {
			const d = device(cleansRowsPullUpsLSit);
			for (const block of marked) await d.mark(block);
			const stops = await walk(await d.open());
			const last = stops.findLast((s) => s.step !== undefined && s.step.blockIndex < rows)!;
			return [last.next, last.setNext, last.waits];
		};
		expect(await afterCleans([rows])).toEqual(['Strict pull-ups 4 × 6', true, false]);
		expect(await afterCleans([rows, pullUps])).toEqual(['L-sit 4 × 15 s', true, true]);
		expect(await afterCleans([rows, pullUps, lSit])).toEqual(['Session', false, false]);
	});

	it('Dec 25, rows marked: the deadlifts lead to the Transition, it to the couplet, and the couplet to Session (rules out "Next" naming the rows already done)', async () => {
		const d = device(coupletDay);
		await d.mark(blockNamed(coupletDay, /^Rows and trunk$/));
		const stops = await walk(await d.open());
		expect(stops.slice(-3).map((s) => [s.next?.split(' · ')[0], s.setNext])).toEqual([['Transition', false], ['Bike and burpees', false], ['Session', false]]);
	});

	it('every frozen session, the first set of each later exercise already on record: when Next crosses to another exercise it names it (rules out a bare "6 reps" that reads as one more of the set just done)', async () => {
		const bare: string[] = [];
		let crossed = 0;
		for (const { session } of sessions) {
			const d = device(session);
			const { steps } = await d.open();
			if (steps.some(canSkip)) continue;
			for (const step of steps.slice(1).filter((s) => s.setIndex === 0)) await d.record(step);
			const stops = await walk(await d.open());
			for (const [i, stop] of stops.slice(0, -1).entries()) {
				const then = stops[i + 1]!.step;
				if (!then || then.setIndex === 0 || (stop.step?.blockIndex === then.blockIndex && stop.step.prescriptionIndex === then.prescriptionIndex)) continue;
				crossed++;
				if (!stop.next?.includes(stepTitle(then).split(' · ')[0]!)) bare.push(`${session.date} ${stop.at} → ${at(then)}: "${stop.next}"`);
			}
		}
		expect(crossed).toBeGreaterThan(10);
		expect(bare).toEqual([]);
	});

	it('Dec 24, the last two holds on record: the first runs into the second, and the second into nothing (rules out a chain that times a hold already logged)', async () => {
		const d = device(cleansRowsPullUpsLSit);
		const { steps } = await d.open();
		const holds = steps.filter((s) => s.hold);
		expect(holds).toHaveLength(4);
		for (const step of steps) if (!step.hold || step.setIndex >= 2) await d.record(step);
		const flow = await d.open();
		await logSet(flow);
		expect([flow.holdFollows, flow.next]).toEqual([true, '15 s']);
		d.pass(60);
		expect(flow.followHold(true)).toBe(true);
		expect(flow.step?.setIndex).toBe(1);
		d.pass(15);
		await flow.holdEnded(15);
		expect([flow.holdFollows, flow.setNext, flow.next]).toEqual([false, false, 'Session']);
		d.pass(60);
		expect(flow.followHold(true)).toBe(false);
		flow.advance();
		expect(place(flow)).toBe('Session');
		expect(doubles(await d.records())).toEqual([]);
	});
});

describe('reopening keeps the place when later work is on record', () => {
	// why: the rest is remembered so that a page the phone dropped comes back to it, with Undo
	const resting = async (d: Device, flow: LogFlow) => {
		d.pass(5);
		const reopened = await d.open();
		return [place(reopened), reopened.saved?.id, reopened.restEndsAt].join() === [place(flow), flow.saved?.id, flow.restEndsAt].join() ? undefined : `${place(flow)} resting → ${place(reopened)}${reopened.saved ? ' saved' : ''}`;
	};

	it('every frozen session without skippable sets, every combination of marked blocks: reopened in any rest, it shows the same set, its Undo and the same rest (rules out finding the resting set only when it is right before the next open one)', async () => {
		const lost = new Set<string>();
		let rests = 0;
		for (const { session } of sessions) {
			const first = await device(session).open();
			if (first.steps.some(canSkip)) continue;
			for (const blocks of subsets(setBlocks(first))) {
				const d = device(session);
				for (const block of blocks) await d.mark(block);
				const flow = await d.open();
				while (place(flow) !== 'Session') {
					if (flow.piece) {
						flow.passPiece();
						continue;
					}
					await logSet(flow);
					if (flow.restEndsAt !== undefined) {
						rests++;
						const wrong = await resting(d, flow);
						if (wrong) lost.add(`${session.date} marked ${blocks.join() || 'nothing'}: ${wrong}`);
					}
					flow.advance();
				}
			}
		}
		expect(rests).toBeGreaterThan(300);
		expect([...lost]).toEqual([]);
	});

	it.each(['Transition', 'Bike and burpees'])('Dec 25, rows marked, reopened on %s: it is still there, not the session step (rules out a later recorded set putting work not yet done behind the athlete)', async (stop) => {
		const d = device(coupletDay);
		await d.mark(blockNamed(coupletDay, /^Rows and trunk$/));
		await walk(await d.open(), stop);
		expect(place(await d.open())).toBe(stop);
	});

	it.each([0, 1])('Dec 10, L-sit marked, in the bench and rows with typed weights, %i of their sets logged: reopened, it is still on that set (rules out reading an open set as skipped because a later block is on record)', async (logged) => {
		const d = device(typedWeightDay);
		await d.mark(blockNamed(typedWeightDay, /L-sit/i));
		const flow = await d.open();
		const bench = flow.steps.filter(canSkip);
		expect(bench.length).toBeGreaterThan(2);
		await walk(flow, at(bench[logged]!));
		expect(place(await d.open())).toBe(at(bench[logged]!));
	});
});
