import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanSession, PlanWeek } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import { pieceKey, rememberedPieces, rememberPieces, type TimedPiece } from './pieces.ts';
import { openLogStore } from './store.ts';
import { savedRun, saveRun } from './timer-run.ts';

const read = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));
// why: the real day the athlete could not log, copied from head-coach/weeks/week-05.json
const repeatsThenRun = PlanSession.parse(read('e2e/fixtures/interval-day/2026-12-30.json'));
const repeatsAlone = PlanWeek.parse(read('e2e/fixtures/coach/weeks/week-02.json')).find((s) => s.date === '2026-12-09')!;
const fightGoneBad = PlanWeek.parse(read('e2e/fixtures/plan/week-11.json')).find((s) => s.date === '2027-02-08')!;

class MemoryStorage implements Storage {
	#items = new Map<string, string>();
	get length() {
		return this.#items.size;
	}
	clear = () => this.#items.clear();
	getItem = (key: string) => this.#items.get(key) ?? null;
	key = (index: number) => [...this.#items.keys()][index] ?? null;
	removeItem = (key: string) => void this.#items.delete(key);
	setItem = (key: string, value: string) => void this.#items.set(key, value);
}

const piecesKey = 'golden-hour.pieces';
let dbCount = 0;

// why: one device. Each open() is a page load over the same log and the same storage
function device(session: PlanSession) {
	const storage = new MemoryStorage();
	const store = openLogStore(`interval-log-${dbCount++}`);
	let now = Date.parse(`${session.date}T16:00:00Z`);
	const key = (piece: TimedPiece) => pieceKey(session.date, piece);
	const intervalPiece = (flow: LogFlow) => flow.pieces.find((p): p is TimedPiece => p.kind === 'timed' && p.prescription.kind === 'intervals')!;
	const d = {
		storage,
		pass: (seconds: number) => void (now += seconds * 1000),
		open: async () => {
			const flow = new LogFlow(session, {
				store: () => store,
				deviceId: () => 'device-1',
				recallRest: () => undefined,
				keepRest: () => {},
				saved: () => {},
				now: () => new Date(now),
				recallPieces: () => rememberedPieces(storage),
				keepPieces: (progress) => rememberPieces(progress, storage),
				timerRun: (piece) => savedRun(key(piece), storage),
				keepTimerRun: (piece, next) => saveRun(key(piece), next, storage)
			});
			await flow.resume();
			return flow;
		},
		start: (flow: LogFlow) => {
			saveRun(key(intervalPiece(flow)), { startedAt: now, marks: [] }, storage);
			d.pass(10);
		},
		tap: (flow: LogFlow) => {
			const run = savedRun(key(intervalPiece(flow)), storage)!;
			saveRun(key(intervalPiece(flow)), { ...run, marks: [...run.marks, now] }, storage);
		},
		rounds: (flow: LogFlow, times: number[]) => {
			for (const [i, seconds] of times.entries()) {
				if (i > 0) d.pass(150);
				d.pass(seconds);
				d.tap(flow);
			}
		},
		saved: async () => [...(await (await store).sessions()).values()]
	};
	return d;
}

function toSession(flow: LogFlow): void {
	for (let i = 0; i < 10 && flow.piece; i++) flow.passPiece();
	expect(flow.onSession && !flow.piece).toBe(true);
}

describe('claim 1: an interval workout ended by a tap is logged per round', () => {
	it('4 x 800 m asks on its own step, filled with whole work seconds, and the session step shows the same four (rules out rest counted in, rounding up, or asking only at the end)', async () => {
		const d = device(repeatsThenRun);
		const flow = await d.open();
		expect(flow.piece?.name).toBe('4 x 800 m');
		expect(flow.result?.kind).toBe('intervals');
		expect(flow.intervalTexts).toEqual([['', '', '', '']]);
		d.start(flow);
		d.rounds(flow, [251.9, 253, 255.2, 250.4]);
		flow.enterResult();
		expect(flow.intervalTexts).toEqual([['4:11', '4:13', '4:15', '4:10']]);
		toSession(flow);
		expect(flow.intervalTexts).toEqual([['4:11', '4:13', '4:15', '4:10']]);
	});

	it('5 x 800 m, the last work of its day, has its five fields on the session step only (rules out no fields where nothing follows)', async () => {
		const flow = await device(repeatsAlone).open();
		expect(flow.result).toBeUndefined();
		toSession(flow);
		expect(flow.intervalTexts).toEqual([['', '', '', '', '']]);
	});

	it('Fight Gone Bad keeps its reps grid and saves no times (rules out a time per round of timed stations)', async () => {
		const d = device(fightGoneBad);
		const flow = await d.open();
		flow.finishEarly();
		toSession(flow);
		expect(flow.intervalTexts).toEqual([]);
		flow.stationTexts[0]![0] = '20';
		flow.sessionRpe = 9;
		await flow.done();
		const [saved] = await d.saved();
		expect(saved?.stationReps?.reps[0]?.[0]).toBe(20);
		expect(saved).not.toHaveProperty('intervalTimes');
	});

	it('times opened mid-workout fill as each round ends; a typed one and a cleared one stay as the athlete left them through later rounds, a reload, Save, Undo and another reload (rules out the clock overwriting a correction, or bringing a cleared time back)', async () => {
		const d = device(repeatsThenRun);
		let flow = await d.open();
		d.start(flow);
		d.rounds(flow, [250, 252]);
		flow.enterResult();
		expect(flow.intervalTexts).toEqual([['4:10', '4:12', '', '']]);
		flow.intervalTexts[0]![0] = '4:08';
		flow.intervalTexts[0]![1] = '';
		flow.keepDraft();
		d.pass(150 + 255);
		d.tap(flow);
		flow.readTimers();
		const kept = [['4:08', '', '4:15', '']];
		expect(flow.intervalTexts).toEqual(kept);
		flow = await d.open();
		flow.enterResult();
		expect(flow.intervalTexts).toEqual(kept);
		toSession(flow);
		flow.sessionRpe = 8;
		await flow.done();
		await flow.undo();
		flow.readTimers();
		expect(flow.intervalTexts).toEqual(kept);
		flow = await d.open();
		flow.readTimers();
		expect(flow.intervalTexts).toEqual(kept);
	});

	it('a round left running past 59:59 stays blank and does not hold Save (rules out a filled time the record refuses)', async () => {
		const d = device(repeatsThenRun);
		const flow = await d.open();
		d.start(flow);
		d.rounds(flow, [250, 3600]);
		flow.enterResult();
		expect(flow.intervalTexts).toEqual([['4:10', '', '', '']]);
		expect(flow.intervalsInvalid).toBe(false);
	});

	it('blank rounds save as null in their place, and a bad one holds Save (rules out dropped blanks shifting rounds, or a bad time saved as null)', async () => {
		const d = device(repeatsThenRun);
		const flow = await d.open();
		toSession(flow);
		flow.sessionRpe = 8;
		flow.intervalTexts[0]![1] = '4:12';
		flow.intervalTexts[0]![3] = '4:75';
		expect(flow.intervalsInvalid).toBe(true);
		await flow.done();
		expect(await d.saved()).toEqual([]);
		flow.intervalTexts[0]![3] = '';
		await flow.done();
		expect((await d.saved()).map((s) => s.intervalTimes)).toEqual([[{ blockIndex: 1, prescriptionIndex: 0, seconds: [null, 252, null, null] }]]);
	});

	it('with every round blank the day still saves, with no interval times (rules out a required time, or an empty list the record refuses)', async () => {
		const d = device(repeatsThenRun);
		const flow = await d.open();
		toSession(flow);
		flow.sessionRpe = 8;
		await flow.done();
		const saved = await d.saved();
		expect(saved).toHaveLength(1);
		expect(saved[0]).not.toHaveProperty('intervalTimes');
	});
});

describe('claim 2: a draft kept by the build before this one still loads', () => {
	it('a distance typed in a draft with no interval times comes back, with four blank rounds (rules out a new required field that throws the whole draft away)', async () => {
		const d = device(repeatsThenRun);
		const flow = await d.open();
		toSession(flow);
		flow.distance = '1.7';
		flow.keepDraft();
		const progress = JSON.parse(d.storage.getItem(piecesKey)!) as { draft: Record<string, unknown> };
		expect(progress.draft).toHaveProperty('intervals');
		delete progress.draft['intervals'];
		d.storage.setItem(piecesKey, JSON.stringify(progress));
		const updated = await d.open();
		expect([updated.distance, updated.intervalTexts]).toEqual(['1.7', [['', '', '', '']]]);
	});
});
