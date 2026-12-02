import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import weekOne from '../../../../plan/week-01.json' with { type: 'json' };
import weekTwo from '../../../../plan/week-02.json' with { type: 'json' };
import weekTwelve from '../../../../plan/week-12.json' with { type: 'json' };
import { blockProgress } from '#lib/domain/block-progress.ts';
import { dayLog, type LogRecord } from '#lib/domain/log.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { newLogEntry, newSessionLog } from './entry.ts';
import { LogFlow } from './flow.svelte.ts';
import { markBlockDone, remainingSets } from './mark-done.ts';
import { logSteps } from './steps.ts';
import { openLogStore, type LogStore } from './store.ts';

const find = (week: unknown, id: string): PlanSession => PlanWeek.parse(week).find((s) => s.id === id)!;
const dec1 = find(weekOne, 'evo5-w01-tue');
const dec8 = find(weekTwo, 'evo5-w02-tue');
const feb15 = find(weekTwelve, 'evo5-w12-mon');
const [warmUp, press, pullUps, accessory] = [0, 1, 2, 3];
const crossFitTotal = 1;
const hspuMax = 2;

let n = 0;
const fresh = () => openLogStore(`mark-done-spec-${n++}`);
const t0 = Date.parse('2026-12-02T08:00:00-07:00');

const position = (r: Pick<LogRecord, 'blockIndex' | 'prescriptionIndex' | 'setIndex'>) => [r.blockIndex, r.prescriptionIndex, r.setIndex];
const byLoggedAt = (a: LogRecord, b: LogRecord) => a.loggedAt.localeCompare(b.loggedAt);
const inBlock = async (store: LogStore, session: PlanSession, blockIndex: number) =>
	(await store.entries()).filter((r) => r.sessionDate === session.date && r.blockIndex === blockIndex).toSorted(byLoggedAt);
async function progressOf(store: LogStore, session: PlanSession, blockIndex: number) {
	const sessions = [...(await store.sessions()).values()];
	return blockProgress(session, dayLog([...(await store.entries()), ...sessions], session.date))[blockIndex];
}
async function logByHand(store: LogStore, session: PlanSession, blockIndex: number, prescriptionIndex: number, setIndex: number, at = t0 - 60_000) {
	const step = logSteps(session).find((s) => s.blockIndex === blockIndex && s.prescriptionIndex === prescriptionIndex && s.setIndex === setIndex)!;
	return store.save(
		newLogEntry(
			{ sessionId: session.id, sessionDate: session.date, blockIndex, prescriptionIndex, setIndex, movement: step.movement, reps: step.reps!, ...(step.load === undefined ? {} : { load: step.load }) },
			'device-1',
			new Date(at)
		)
	);
}

describe('claim 5, the real case: Dec 1 saved, Accessory never logged', () => {
	it('records 6 alternating sets, DB floor press then barbell row, 3 each, at 8 reps with no load, and Accessory reads Done (rules out the top of the 8-10 range, a load of 0, all presses before all rows, or a wrong block index)', async () => {
		const store = await fresh();
		await store.saveSession(newSessionLog({ sessionId: dec1.id, sessionDate: dec1.date, rpe: 7 }, 'device-1', new Date(t0 - 3_600_000)));
		expect(await progressOf(store, dec1, accessory)).toEqual({ done: 0, total: 6 });

		const ids = await markBlockDone(store, dec1, accessory, 'device-1', t0);

		expect(ids).toHaveLength(6);
		const marked = await inBlock(store, dec1, accessory);
		expect(marked.map((r) => r.id).toSorted()).toEqual([...ids].toSorted());
		expect(marked.map((r) => [r.movement, r.prescriptionIndex, r.setIndex])).toEqual([
			['bench_press', 0, 0], ['weighted_row', 1, 0],
			['bench_press', 0, 1], ['weighted_row', 1, 1],
			['bench_press', 0, 2], ['weighted_row', 1, 2]
		]);
		for (const r of marked) {
			expect(r).toMatchObject({ sessionId: 'evo5-w01-tue', sessionDate: '2026-12-01', blockIndex: 3, reps: 8, deviceId: 'device-1', revision: 1 });
			expect(r).not.toHaveProperty('load');
			expect(r).not.toHaveProperty('deletedAt');
		}
		expect(await progressOf(store, dec1, accessory)).toEqual({ done: 6, total: 6 });
	});

	it('the marked sets wait in the outbox to sync, like any logged set (rules out writing them as already synced, or outside the store)', async () => {
		const store = await fresh();
		const ids = await markBlockDone(store, dec1, accessory, 'device-1', t0);
		const pending = (await store.pending(100)).map((r) => r.id);
		expect(pending.toSorted()).toEqual([...ids].toSorted());
		expect(await store.pendingCount()).toBe(6);
	});

	it('touches no other block of the day (rules out marking the whole session)', async () => {
		const store = await fresh();
		await markBlockDone(store, dec1, accessory, 'device-1', t0);
		for (const other of [warmUp, press, pullUps]) expect(await inBlock(store, dec1, other), `block ${other}`).toEqual([]);
	});
});

describe('claim 2: each remaining set at its prescribed values', () => {
	it('percent sets carry the Wendler rounded load the guided flow shows: Dec 1 press 90/100/115 × 5 then 3 × 5 at 90 (rules out the raw training max × pct, e.g. 87.75, or the training max itself)', async () => {
		const store = await fresh();
		await markBlockDone(store, dec1, press, 'device-1', t0);
		const marked = await inBlock(store, dec1, press);
		expect(marked.map((r) => [r.prescriptionIndex, r.setIndex, r.load, r.reps, r.movement])).toEqual([
			[0, 0, 90, 5, 'shoulder_press'], [0, 1, 100, 5, 'shoulder_press'], [0, 2, 115, 5, 'shoulder_press'],
			[1, 0, 90, 5, 'shoulder_press'], [1, 1, 90, 5, 'shoulder_press'], [1, 2, 90, 5, 'shoulder_press']
		]);
		const guided = logSteps(dec1).filter((s) => s.blockIndex === press);
		expect(marked.map((r) => r.load)).toEqual(guided.map((s) => s.load));
	});

	it('a marked set is the same record the guided flow writes for that set, apart from id and time (rules out a second record shape, e.g. no sessionId)', async () => {
		const guidedStore = openLogStore(`mark-done-spec-${n++}`);
		const flow = new LogFlow(dec1, {
			store: () => guidedStore,
			deviceId: () => 'device-1',
			recallRest: () => undefined,
			keepRest: () => undefined,
			saved: () => undefined,
			now: () => new Date(t0)
		});
		await flow.resume();
		await flow.done();
		const [guided] = await (await guidedStore).entries();

		const store = await fresh();
		await markBlockDone(store, dec1, press, 'device-1', t0);
		const [marked] = await inBlock(store, dec1, press);
		const shape = ({ id: _id, loggedAt: _at, ...rest }: LogRecord) => rest;
		expect(shape(marked!)).toEqual(shape(guided!));
	});

	it('fixed sets with a prescribed load carry it; enter-load attempts are left unrecorded and the block reads 20/21 (Feb 15 CrossFit Total; rules out recording an attempt with no load, or a load of 0)', async () => {
		const store = await fresh();
		const ids = await markBlockDone(store, feb15, crossFitTotal, 'device-1', t0);
		expect(ids).toHaveLength(18);
		const marked = await inBlock(store, feb15, crossFitTotal);
		const attempts = [6, 13, 20];
		expect(marked.some((r) => attempts.includes(r.prescriptionIndex))).toBe(false);
		const prescribed = feb15.blocks[crossFitTotal]!.prescriptions;
		for (const r of marked) {
			const p = prescribed[r.prescriptionIndex]!;
			expect(p.kind).toBe('fixedSets');
			if (p.kind !== 'fixedSets') continue;
			expect([r.movement, r.reps, r.load]).toEqual([p.movement, p.reps, p.load]);
		}
		expect(marked.map((r) => r.load).slice(0, 6)).toEqual([100, 155, 190, 210, 230, 245]);
		expect(await progressOf(store, feb15, crossFitTotal)).toEqual({ done: 20, total: 21 });
	});

	it('a max-reps set is left unrecorded beside fixed sets: Dec 8 HSPU max + pull-ups 3 × 5 records the 3 pull-up sets only and reads 3/4 (rules out a max-reps record at 0 reps or at the next set\'s reps)', async () => {
		const store = await fresh();
		await markBlockDone(store, dec8, hspuMax, 'device-1', t0);
		const marked = await inBlock(store, dec8, hspuMax);
		expect(marked.map((r) => [r.movement, r.prescriptionIndex, r.setIndex, r.reps])).toEqual([
			['pull_up', 1, 0, 5], ['pull_up', 1, 1, 5], ['pull_up', 1, 2, 5]
		]);
		expect(marked.every((r) => r.load === undefined)).toBe(true);
		expect(await progressOf(store, dec8, hspuMax)).toEqual({ done: 3, total: 4 });
	});

	it('a free-text-only block records nothing (Dec 1 warm-up)', async () => {
		const store = await fresh();
		expect(remainingSets(dec1, warmUp, [])).toEqual([]);
		expect(await markBlockDone(store, dec1, warmUp, 'device-1', t0)).toEqual([]);
		expect(await store.pendingCount()).toBe(0);
	});
});

describe('ruling 7: a tap records at least one set, or there is nothing to mark', () => {
	const allWeeks = Object.values(import.meta.glob<unknown>('../../../../plan/week-*.json', { eager: true, import: 'default' })).flatMap((w) => PlanWeek.parse(w));
	const named = (date: string, name: string) => {
		const session = allWeeks.find((s) => s.date === date)!;
		return { session, blockIndex: session.blocks.findIndex((b) => b.name === name) };
	};

	it.each([
		['2026-12-04', 'Clean and jerk single'],
		['2027-02-15', 'Pull-up max'],
		['2026-12-10', 'Ring dip and L-sit max'],
		['2027-02-23', 'Skill tests']
	])('%s %s (max-rep or enter-load sets only) has nothing to record (rules out a record with no reps or no load)', async (date, name) => {
		const { session, blockIndex } = named(date, name);
		expect(blockIndex).toBeGreaterThanOrEqual(0);
		expect(remainingSets(session, blockIndex, [])).toEqual([]);
		const store = await fresh();
		expect(await markBlockDone(store, session, blockIndex, 'device-1', t0)).toEqual([]);
		expect(await store.pendingCount()).toBe(0);
	});

	it('across the whole plan, every recorded set has reps, and a load exactly when the guided flow prescribes one (rules out a max-rep or enter-load set slipping through in any week)', () => {
		let total = 0;
		for (const session of allWeeks) {
			const steps = logSteps(session);
			session.blocks.forEach((_, blockIndex) => {
				for (const set of remainingSets(session, blockIndex, [])) {
					total++;
					const step = steps.find((s) => s.blockIndex === blockIndex && s.prescriptionIndex === set.prescriptionIndex && s.setIndex === set.setIndex)!;
					expect(step.enterLoad, `${session.date} ${blockIndex}`).toBeFalsy();
					expect(set.reps).toBe(step.reps);
					expect(set.reps).toBeGreaterThan(0);
					expect(set.load).toBe(step.load);
				}
			});
		}
		expect(total).toBeGreaterThan(100);
	});
});

describe('claim 2: sets already logged are not duplicated', () => {
	it('with 2 press sets logged by hand, marking records the other 4, one record per set (rules out recording every prescribed set)', async () => {
		const store = await fresh();
		await logByHand(store, dec1, press, 0, 0);
		await logByHand(store, dec1, press, 0, 1);
		const ids = await markBlockDone(store, dec1, press, 'device-1', t0);
		expect(ids).toHaveLength(4);
		const all = await inBlock(store, dec1, press);
		expect(all.map(position).map(String).toSorted()).toEqual(
			[[1, 0, 0], [1, 0, 1], [1, 0, 2], [1, 1, 0], [1, 1, 1], [1, 1, 2]].map(String)
		);
		expect(await progressOf(store, dec1, press)).toEqual({ done: 6, total: 6 });
	});

	it('marking a block twice records nothing the second time, and a fully logged block has nothing remaining', async () => {
		const store = await fresh();
		await markBlockDone(store, dec1, pullUps, 'device-1', t0);
		expect(await markBlockDone(store, dec1, pullUps, 'device-1', t0 + 1000)).toEqual([]);
		expect(remainingSets(dec1, pullUps, await store.entries())).toEqual([]);
		expect(await inBlock(store, dec1, pullUps)).toHaveLength(5);
	});

	it('a set logged at the same position on another date does not count as logged on this one (rules out matching by position alone)', async () => {
		const store = await fresh();
		const dec8Press = { ...dec1, id: dec8.id, date: dec8.date };
		await logByHand(store, dec8Press, press, 0, 0);
		expect(await markBlockDone(store, dec1, press, 'device-1', t0)).toHaveLength(6);
	});

	it('an undone set is recorded again (rules out reading tombstones as logged)', async () => {
		const store = await fresh();
		const undone = await logByHand(store, dec1, press, 0, 0);
		await store.undo(undone.id);
		expect(await markBlockDone(store, dec1, press, 'device-1', t0)).toHaveLength(6);
	});
});

describe('claim 3: undo takes back exactly what the tap created', () => {
	it('with one Accessory set logged by hand, undoing the 5 marked ids tombstones those 5 (pending, to sync), keeps the hand-logged set and the saved session, and the block reads 1/6 again (rules out deleting rows, or undoing the whole block)', async () => {
		const store = await fresh();
		const session = await store.saveSession(newSessionLog({ sessionId: dec1.id, sessionDate: dec1.date, rpe: 7 }, 'device-1', new Date(t0 - 3_600_000)));
		const byHand = await logByHand(store, dec1, accessory, 0, 0);
		const ids = await markBlockDone(store, dec1, accessory, 'device-1', t0);
		expect(ids).toHaveLength(5);
		expect(ids).not.toContain(byHand.id);

		for (const id of ids) await store.undo(id);

		expect((await inBlock(store, dec1, accessory)).map((r) => r.id)).toEqual([byHand.id]);
		const outbox = await store.pending(100);
		for (const id of ids) expect(outbox.find((r) => r.id === id), id).toMatchObject({ deletedAt: expect.any(String), revision: 2 });
		expect(outbox.find((r) => r.id === byHand.id)).not.toHaveProperty('deletedAt');
		expect((await store.sessions()).get(dec1.date)?.id).toBe(session.id);
		expect(await progressOf(store, dec1, accessory)).toEqual({ done: 1, total: 6 });
	});
});

describe('claim 4: the session step after marking', () => {
	it('with every set block of Dec 1 marked, the guided flow opens on its Session step and saves the session as before (rules out it reopening on a set, or needing a new session UI)', async () => {
		const store = openLogStore(`mark-done-spec-${n++}`);
		for (const block of [press, pullUps, accessory]) await markBlockDone(await store, dec1, block, 'device-1', t0 + block * 100);
		const flow = new LogFlow(dec1, {
			store: () => store,
			deviceId: () => 'device-1',
			recallRest: () => undefined,
			keepRest: () => undefined,
			saved: () => undefined,
			now: () => new Date(t0 + 60_000)
		});
		await flow.resume();
		expect(flow.onSession).toBe(true);
		flow.sessionRpe = 6;
		await flow.done();
		expect(flow.savedSession).toMatchObject({ sessionDate: '2026-12-01', rpe: 6 });
		expect((await (await store).sessions()).get('2026-12-01')).toMatchObject({ rpe: 6 });
	});
});
