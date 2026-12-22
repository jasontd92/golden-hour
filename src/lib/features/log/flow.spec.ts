import 'fake-indexeddb/auto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import week from '../../../../plan/week-08.json' with { type: 'json' };
import retestWeek from '../../../../plan/week-13.json' with { type: 'json' };
import { isHardSession, PlanSession, PlanWeek } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import type { Rest } from './rest.ts';
import { openLogStore, type LogStore } from './store.ts';

const [monday] = PlanWeek.parse(week);
const [, skillTests] = PlanWeek.parse(retestWeek);
const plannedSessions = readdirSync('plan')
	.filter((file) => /^week-\d+\.json$/.test(file))
	.flatMap((file) => PlanWeek.parse(JSON.parse(readFileSync(`plan/${file}`, 'utf8'))));
const t0 =Date.parse('2027-01-18T09:00:00Z');
let dbCount = 0;

const easyRun = PlanSession.parse({
	id: 'evo5-w02-tue',
	signedBy: ['first'],
	date: '2026-12-08',
	week: 2,
	title: 'Easy run',
	why: 'Aerobic base.',
	location: 'home',
	blocks: [{ name: 'Run', kind: 'conditioning', minutes: 40, hard: false, prescriptions: [{ kind: 'steady', movement: 'run', minutes: 40 }] }]
});

const pullUpsThenFran = PlanSession.parse({
	id: 'evo5-w02-wed',
	signedBy: ['glassman'],
	date: '2026-12-09',
	week: 2,
	title: 'Pull-ups + Fran',
	why: 'Benchmark.',
	location: 'rec',
	blocks: [
		{ name: 'Strength', kind: 'strength', minutes: 10, hard: false, prescriptions: [{ kind: 'fixedSets', movement: 'pull_up', sets: 2, reps: 5 }] },
		{
			name: 'Fran',
			kind: 'metcon',
			minutes: 10,
			hard: true,
			prescriptions: [{ kind: 'forTime', rounds: 3, movements: [{ movement: 'thruster', reps: 21, load: 95 }] }]
		}
	]
});

function harness(session: PlanSession = monday!) {
	const store = openLogStore(`flow-${dbCount++}`);
	let rest: Rest | undefined;
	let now = t0;
	let syncRequests = 0;
	const flow = () =>
		new LogFlow(session, {
			store: () => store,
			deviceId: () => 'device-1',
			recallRest: () => rest,
			keepRest: (next) => (rest = next),
			saved: () => syncRequests++,
			now: () => new Date(now)
		});
	return {
		store: store as Promise<LogStore>,
		flow,
		rest: () => rest,
		tick: (ms: number) => (now += ms),
		syncRequests: () => syncRequests
	};
}

describe('LogFlow', () => {
	it('defaults reps to the prescribed minimum and never goes below zero', async () => {
		const flow = harness().flow();
		await flow.resume();
		expect(flow.reps).toBe(5);
		for (let i = 0; i < 7; i++) flow.less();
		expect(flow.reps).toBe(0);
		flow.more();
		expect(flow.reps).toBe(1);
	});

	it('records a ring-dip max set with no target as the reps counted up from zero', async () => {
		const h = harness(skillTests);
		const flow = h.flow();
		await flow.resume();
		const dip = flow.steps.findIndex((step) => step.movement === 'dip');
		expect(dip).toBeGreaterThan(0);
		for (let i = 0; i < dip; i++) {
			await flow.done();
			flow.advance();
		}
		expect(flow.step).toMatchObject({ movement: 'dip' });
		expect(flow.step).not.toHaveProperty('reps');
		expect(flow.reps).toBe(0);
		for (let i = 0; i < 9; i++) flow.more();
		await flow.done();
		const dips = (await (await h.store).entries()).filter((r) => r.movement === 'dip');
		expect(dips).toMatchObject([{ sessionId: 'evo5-w13-tue', blockIndex: 1, prescriptionIndex: 1, setIndex: 0, reps: 9 }]);
		expect(dips[0]).not.toHaveProperty('load');
	});

	it('Done writes the set locally first, starts a wall-clock rest and asks for a sync', async () => {
		const h = harness();
		const flow = h.flow();
		await flow.resume();
		flow.more();
		flow.rpe = 7.5;
		flow.note = '  felt fast  ';
		await flow.done();

		const [saved] = await (await h.store).pending(10);
		expect(saved).toMatchObject({
			sessionId: 'evo5-w08-mon',
			sessionDate: '2027-01-18',
			blockIndex: 1,
			prescriptionIndex: 0,
			setIndex: 0,
			movement: 'back_squat',
			load: 155,
			reps: 6,
			rpe: 7.5,
			note: 'felt fast',
			loggedAt: '2027-01-18T09:00:00.000Z',
			deviceId: 'device-1'
		});
		expect(flow.saved?.id).toBe(saved?.id);
		// why: re-prescribed for the typed-rest change: week 8 Monday back squat prescribes 120 s (its Rest detail, "2 min"); the 90 s default is gone
		expect(monday!.blocks[1]!.restSeconds).toBe(120);
		expect(flow.restEndsAt).toBe(t0 + 120_000);
		expect(h.rest()).toEqual({ sessionDate: '2027-01-18', entryId: saved?.id, endsAt: t0 + 120_000 });
		expect(h.syncRequests()).toBe(1);
	});

	it('Undo is a tombstone that stays in the outbox, and the set can be logged again', async () => {
		const h = harness();
		const flow = h.flow();
		await flow.resume();
		await flow.done();
		const id = flow.saved?.id;
		h.tick(5_000);
		await flow.undo();

		const store = await h.store;
		expect(await store.entries()).toEqual([]);
		expect(await store.pending(10)).toEqual([expect.objectContaining({ id, deletedAt: '2027-01-18T09:00:05.000Z', revision: 2 })]);
		expect(flow.saved).toBeUndefined();
		expect(flow.index).toBe(0);
		expect(h.rest()).toBeUndefined();

		await flow.done();
		expect((await store.entries()).map((r) => r.setIndex)).toEqual([0]);
	});

	it('Next moves on to the following set with its own default reps', async () => {
		const flow = harness().flow();
		await flow.resume();
		flow.less();
		await flow.done();
		expect(flow.next).toBe('175 lb × 5');
		flow.advance();
		expect(flow.index).toBe(1);
		expect(flow.saved).toBeUndefined();
		expect(flow.reps).toBe(5);
	});

	it('a reload resumes at the first unlogged set, or on the resting set while its rest is remembered', async () => {
		const h = harness();
		const first = h.flow();
		await first.resume();
		for (let i = 0; i < 3; i++) {
			await first.done();
			if (i < 2) first.advance();
		}

		const resting = h.flow();
		await resting.resume();
		expect(resting.index).toBe(2);
		expect(resting.saved?.id).toBe(first.saved?.id);
		expect(resting.restEndsAt).toBe(first.restEndsAt);

		resting.advance();
		const reopened = h.flow();
		await reopened.resume();
		expect(reopened.index).toBe(3);
		expect(reopened.saved).toBeUndefined();
		expect(reopened.ready).toBe(true);
	});

	it('a session with no sets opens straight on the Session step and saves a session record', async () => {
		const h = harness(easyRun);
		const flow = h.flow();
		await flow.resume();
		expect(flow.onSession).toBe(true);
		expect(flow.scored).toBeUndefined();
		expect(flow.sessionRpe).toBeUndefined();
		flow.sessionRpe = 4;
		flow.sessionRpe = 9;
		flow.note = ' legs heavy ';
		await flow.done();

		const store = await h.store;
		expect(await store.entries()).toEqual([]);
		expect([...(await store.sessions()).values()]).toEqual([
			{
				kind: 'session',
				id: flow.savedSession?.id,
				sessionId: 'evo5-w02-tue',
				sessionDate: '2026-12-08',
				rpe: 9,
				note: 'legs heavy',
				loggedAt: new Date(t0).toISOString(),
				deviceId: 'device-1',
				revision: 1
			}
		]);
		expect(h.syncRequests()).toBe(1);

		const reopened = h.flow();
		await reopened.resume();
		expect(reopened.savedSession?.id).toBe(flow.savedSession?.id);
		expect(reopened.sessionRpe).toBe(9);
		await reopened.undo();
		expect([...(await store.sessions()).values()]).toEqual([]);
		expect(reopened.savedSession).toBeUndefined();
		expect(reopened.onSession).toBe(true);
	});

	// why: re-prescribed for the plan-order guide: Fran is a step of its own between the last pull-up and the Session step
	it('after the last set comes the for-time block by name, then the Session step, scored for it', async () => {
		const h = harness(pullUpsThenFran);
		const flow = h.flow();
		await flow.resume();
		await flow.done();
		flow.advance();
		await flow.done();
		expect(flow.next).toBe('Fran · 3 rounds for time');
		flow.advance();
		expect([flow.piece?.name, flow.next]).toEqual(['Fran', 'Session']);
		flow.passPiece();
		expect(flow.piece).toBeUndefined();
		expect(flow.onSession).toBe(true);
		expect(flow.step).toBeUndefined();
		expect(flow.sessionRpe).toBeUndefined();
		expect(h.rest()).toBeUndefined();
		expect(flow.scored).toEqual({ blockIndex: 1, prescriptionIndex: 0, type: 'time' });

		flow.sessionRpe = 7;
		flow.score = '4:75';
		expect(flow.scoreInvalid).toBe(true);
		await flow.done();
		expect(flow.savedSession).toBeUndefined();

		flow.score = '4:05';
		expect(flow.scoreInvalid).toBe(false);
		await flow.done();
		const [saved] = (await (await h.store).sessions()).values();
		expect(saved).toMatchObject({ rpe: 7, score: { blockIndex: 1, prescriptionIndex: 0, type: 'time', value: 245 } });

		const reopened = h.flow();
		await reopened.resume();
		expect(reopened.onSession).toBe(true);
		expect(reopened.score).toBe('4:05');
	});

	it('a reload after the last set, once rest is over, lands on the Session step', async () => {
		const h = harness(pullUpsThenFran);
		const flow = h.flow();
		await flow.resume();
		await flow.done();
		flow.advance();
		await flow.done();

		const resting = h.flow();
		await resting.resume();
		expect(resting.index).toBe(1);
		expect(resting.saved).toBeDefined();

		resting.advance();
		const reopened = h.flow();
		await reopened.resume();
		expect(reopened.onSession).toBe(true);
		expect(reopened.savedSession).toBeUndefined();
	});

	it('logging a session again pre-fills the Session step and replaces the record', async () => {
		const h = harness(pullUpsThenFran);
		const first = h.flow();
		await first.resume();
		await first.done();
		first.advance();
		await first.done();
		first.advance();
		first.sessionRpe = 8;
		first.score = '4:05';
		first.note = 'paced it';
		await first.done();
		const id = first.savedSession?.id;
		await first.undo();
		expect([first.sessionRpe, first.score, first.note]).toEqual([8, '4:05', 'paced it']);

		h.tick(3_600_000);
		const again = h.flow();
		await again.resume();
		expect(again.onSession).toBe(true);
		expect(again.savedSession).toBeUndefined();
		expect([again.sessionRpe, again.score, again.note]).toEqual([8, '4:05', 'paced it']);
		again.sessionRpe = 9;
		again.score = '3:58';
		await again.done();

		expect([...(await (await h.store).sessions()).values()]).toEqual([
			{
				kind: 'session',
				id,
				sessionId: 'evo5-w02-wed',
				sessionDate: '2026-12-09',
				rpe: 9,
				score: { blockIndex: 1, prescriptionIndex: 0, type: 'time', value: 238 },
				note: 'paced it',
				loggedAt: new Date(t0 + 3_600_000).toISOString(),
				deviceId: 'device-1',
				revision: 3
			}
		]);
		expect(again.savedSession?.id).toBe(id);
	});

	const onTheSessionStep = async (session: PlanSession) => {
		const h = harness(session);
		const flow = h.flow();
		await flow.resume();
		if (!flow.onSession) flow.finishEarly();
		expect(flow.onSession).toBe(true);
		return { h, flow };
	};

	it('preselects no effort on any planned day, hard or easy (rules out a default kept for easy days, or for weeks past the first)', async () => {
		expect(plannedSessions.filter(isHardSession).length).toBeGreaterThan(20);
		expect(plannedSessions.filter((s) => !isHardSession(s)).length).toBeGreaterThan(20);
		for (const session of plannedSessions) {
			const { flow } = await onTheSessionStep(session);
			expect(flow.sessionRpe, session.id).toBeUndefined();
		}
	});

	it.each([
		['easy', easyRun],
		['hard', pullUpsThenFran]
	])('calling done on an %s day with no effort writes nothing, then saves the last effort chosen (rules out only disabling the button, or saving a fallback)', async (_kind, session) => {
		const { h, flow } = await onTheSessionStep(session);
		flow.note = 'legs heavy';
		await flow.done();
		const store = await h.store;
		expect(flow.savedSession).toBeUndefined();
		expect(await store.pending(10)).toEqual([]);
		expect(h.syncRequests()).toBe(0);
		expect(flow.note).toBe('legs heavy');

		flow.sessionRpe = 3;
		flow.sessionRpe = 6;
		await flow.done();
		expect([...(await store.sessions()).values()]).toMatchObject([{ rpe: 6, note: 'legs heavy' }]);
	});

	it('a score alone does not stand in for an effort (rules out checking only that the score parses)', async () => {
		const { h, flow } = await onTheSessionStep(pullUpsThenFran);
		flow.score = '4:05';
		await flow.done();
		expect(flow.savedSession).toBeUndefined();
		expect(await (await h.store).pending(10)).toEqual([]);
	});

	it('reopening a session that was finished early shows its saved effort (rules out a blank effort when sets are left)', async () => {
		const { h, flow } = await onTheSessionStep(pullUpsThenFran);
		flow.sessionRpe = 5;
		await flow.done();
		const reopened = h.flow();
		await reopened.resume();
		if (!reopened.onSession) reopened.finishEarly();
		expect(reopened.savedSession?.rpe).toBe(5);
		expect(reopened.sessionRpe).toBe(5);
	});

	it('after Undo the previous saved effort is still chosen, can be changed, and saves (rules out a blank after Undo that loses a right choice)', async () => {
		const { h, flow } = await onTheSessionStep(easyRun);
		flow.sessionRpe = 4;
		await flow.done();
		await flow.undo();
		expect(flow.sessionRpe).toBe(4);
		await flow.done();
		expect([...(await (await h.store).sessions()).values()]).toMatchObject([{ rpe: 4 }]);
		await flow.undo();
		flow.sessionRpe = 7;
		await flow.done();
		expect([...(await (await h.store).sessions()).values()]).toMatchObject([{ rpe: 7 }]);
	});
});

describe('claim: resume opens the saved session whenever a live session record exists, even with sets unlogged', () => {
	// why: pullUpsThenFran has two pull-up sets; saving the session before both are logged leaves sets unlogged
	async function savedWithSetsLeft(logged: number) {
		const h = harness(pullUpsThenFran);
		const flow = h.flow();
		await flow.resume();
		for (let i = 0; i < logged; i++) {
			await flow.done();
			flow.advance();
		}
		flow.finishEarly();
		expect(flow.onSession).toBe(true);
		flow.sessionRpe = 6;
		flow.note = 'short on time';
		await flow.done();
		expect(flow.savedSession).toBeDefined();
		return { h, flow };
	}

	it.each([0, 1])('with %i of 2 sets logged and the session saved, a reopen lands on the saved session with its RPE and note, no finishEarly needed (rules out reopening on the first unlogged set)', async (logged) => {
		const { h, flow } = await savedWithSetsLeft(logged);
		const reopened = h.flow();
		await reopened.resume();
		expect(reopened.ready).toBe(true);
		expect(reopened.onSession).toBe(true);
		expect(reopened.step).toBeUndefined();
		expect(reopened.savedSession?.id).toBe(flow.savedSession?.id);
		expect(reopened.sessionRpe).toBe(6);
		expect(reopened.note).toBe('short on time');
	});

	it('the reopened saved session still has unlogged sets in the store (rules out the fix logging or dropping the missing sets)', async () => {
		const { h } = await savedWithSetsLeft(1);
		const reopened = h.flow();
		await reopened.resume();
		expect((await (await h.store).entries()).map((e) => e.setIndex)).toEqual([0]);
	});

	it('with the session record undone (a tombstone), a reopen goes back to the first unlogged set (rules out a deleted record counting as saved)', async () => {
		const { h, flow } = await savedWithSetsLeft(1);
		await flow.undo();
		const reopened = h.flow();
		await reopened.resume();
		expect(reopened.onSession).toBe(false);
		expect(reopened.savedSession).toBeUndefined();
		expect(reopened.index).toBe(1);
		expect(reopened.step).toMatchObject({ movement: 'pull_up' });
	});

	it('with no session record and a set logged and rested, a reopen opens the next unlogged set, not the Session step (rules out always opening the session once anything is logged)', async () => {
		const h = harness(pullUpsThenFran);
		const first = h.flow();
		await first.resume();
		await first.done();
		first.advance();
		const reopened = h.flow();
		await reopened.resume();
		expect(reopened.onSession).toBe(false);
		expect(reopened.index).toBe(1);
	});

	it('with nothing logged at all, a reopen opens the first set (rules out the Session step as a default)', async () => {
		const reopened = harness(pullUpsThenFran).flow();
		await reopened.resume();
		expect(reopened.onSession).toBe(false);
		expect(reopened.index).toBe(0);
	});
});

describe('the Friday clean and jerk single', () => {
	const friday = plannedSessions.find((s) => s.id === 'evo5-w01-fri')!;

	async function atTheSingle() {
		const h = harness(friday);
		const flow = h.flow();
		await flow.resume();
		expect(flow.step?.movement).toBe('clean_and_jerk');
		return { h, flow, store: await h.store };
	}

	const reopen = async (h: ReturnType<typeof harness>) => {
		const flow = h.flow();
		await flow.resume();
		return flow;
	};

	it('starts with no weight, steps up from empty to 45, and steps back down to empty (rules out a prefilled bar, or a first step of 5)', async () => {
		const { flow } = await atTheSingle();
		expect(flow.load).toBeUndefined();
		flow.lighter();
		expect(flow.load).toBeUndefined();
		flow.heavier();
		expect(flow.load).toBe(45);
		flow.heavier();
		expect(flow.load).toBeGreaterThan(45);
		for (let i = 0; i < 5; i++) flow.lighter();
		expect(flow.load).toBeUndefined();
	});

	it.each([undefined, 0, -45, Number.NaN])('done() with a weight of %s saves nothing and stays on the step (rules out guarding only the button, or only undefined)', async (load) => {
		const { h, flow, store } = await atTheSingle();
		flow.load = load;
		await flow.done();
		expect(flow.saved).toBeUndefined();
		expect(flow.step?.movement).toBe('clean_and_jerk');
		expect(await store.pending(10)).toEqual([]);
		expect(h.syncRequests()).toBe(0);
	});

	it.each([0.5, 33, 102.5, 135])('a weight of %s lb is saved as typed: one clean and jerk set of one rep (rules out rounding to plates, a 45 lb floor, or a saved prescription load)', async (load) => {
		const { flow, store } = await atTheSingle();
		flow.load = load;
		await flow.done();
		expect(await store.entries()).toMatchObject([{ sessionId: 'evo5-w01-fri', movement: 'clean_and_jerk', setIndex: 0, reps: 1, load }]);
	});

	it('the typed weight stays on the single: every deadlift set keeps its own lift, load and reps (rules out the weight carrying into later sets)', async () => {
		const { flow, store } = await atTheSingle();
		flow.load = 155;
		// why: r1 added 3 × 5 at 180 back-off sets after the three main deadlift sets: 1 + 3 + 3 steps
		for (let i = 0; i < 7; i++) {
			await flow.done();
			flow.advance();
		}
		expect(flow.onSession).toBe(true);
		const entries = (await store.entries()).toSorted((a, b) => a.blockIndex - b.blockIndex || a.prescriptionIndex - b.prescriptionIndex || a.setIndex - b.setIndex);
		expect(entries.map((r) => [r.movement, r.load, r.reps])).toEqual([
			['clean_and_jerk', 155, 1],
			['deadlift', 180, 5],
			['deadlift', 210, 5],
			['deadlift', 240, 5],
			['deadlift', 180, 5],
			['deadlift', 180, 5],
			['deadlift', 180, 5]
		]);
	});

	it('Skip logs nothing, asks for no sync and moves to the first deadlift set (rules out saving a zero or empty record)', async () => {
		const { h, flow, store } = await atTheSingle();
		flow.load = 135;
		flow.skip();
		expect(flow.step).toMatchObject({ movement: 'deadlift', setIndex: 0 });
		expect(flow.saved).toBeUndefined();
		expect(flow.load).toBeUndefined();
		expect(await store.pending(10)).toEqual([]);
		expect(h.syncRequests()).toBe(0);
	});

	it('a skipped single does not block finishing, and a reload returns to the Session step (rules out counting it as an open set)', async () => {
		const { h, flow, store } = await atTheSingle();
		flow.skip();
		// why: six deadlift sets since r1, three main and three back-off
		for (let i = 0; i < 6; i++) {
			await flow.done();
			flow.advance();
		}
		expect(flow.onSession).toBe(true);
		const reloaded = await reopen(h);
		expect(reloaded.onSession).toBe(true);
		reloaded.sessionRpe = 6;
		await reloaded.done();
		expect([...(await store.sessions()).values()]).toMatchObject([{ sessionId: 'evo5-w01-fri', rpe: 6 }]);
		expect((await store.entries()).map((r) => r.movement)).toEqual(Array(6).fill('deadlift'));
		expect((await reopen(h)).savedSession?.rpe).toBe(6);
	});

	it('a skip survives a reload once a later set is logged, resting or not (rules out a reload going back to the single)', async () => {
		const { h, flow } = await atTheSingle();
		flow.skip();
		await flow.done();
		const resting = await reopen(h);
		expect(resting.step).toMatchObject({ movement: 'deadlift', setIndex: 0 });
		expect(resting.saved?.id).toBe(flow.saved?.id);
		resting.advance();
		expect((await reopen(h)).step).toMatchObject({ movement: 'deadlift', setIndex: 1 });
	});

	it('a reload before the single is reached or skipped opens on it, still empty (rules out treating every unlogged single as skipped)', async () => {
		const { h } = await atTheSingle();
		const reloaded = await reopen(h);
		expect(reloaded.step?.movement).toBe('clean_and_jerk');
		expect(reloaded.load).toBeUndefined();
	});

	it('skip() does nothing on a deadlift set, a saved single or the Session step (rules out skipping any set)', async () => {
		const { flow } = await atTheSingle();
		flow.load = 135;
		await flow.done();
		flow.skip();
		expect(flow.step?.movement).toBe('clean_and_jerk');
		expect(flow.saved?.load).toBe(135);
		flow.advance();
		flow.skip();
		expect(flow.step).toMatchObject({ movement: 'deadlift', setIndex: 0 });
		flow.finishEarly();
		flow.skip();
		expect(flow.onSession).toBe(true);
	});

	it('no planned step other than the single and the three third attempts can be skipped or needs a typed weight (rules out a skip keyed to a missing load, as bodyweight sets have)', () => {
		let others = 0;
		for (const session of plannedSessions) {
			const flow = harness(session).flow();
			const entered = session.id === friday.id ? [0] : session.id === 'evo5-w12-mon' ? [6, 13, 20] : [];
			expect(entered.map((i) => flow.steps[i]?.enterLoad), session.id).toEqual(entered.map(() => true));
			const steps = flow.steps.filter((_, i) => !entered.includes(i));
			others += steps.length;
			expect(steps.filter((step) => step.enterLoad), session.id).toEqual([]);
			if (session.id === friday.id || flow.steps.length === 0) continue;
			flow.skip();
			expect(flow.index, session.id).toBe(0);
			expect(flow.loadMissing, session.id).toBe(false);
		}
		expect(others).toBeGreaterThan(100);
	});

	it('Undo keeps the weight, and saving again keeps it (rules out Undo emptying the field)', async () => {
		const { flow, store } = await atTheSingle();
		flow.load = 132.5;
		await flow.done();
		await flow.undo();
		expect(flow.load).toBe(132.5);
		expect(await store.entries()).toEqual([]);
		await flow.done();
		expect(await store.entries()).toMatchObject([{ load: 132.5, reps: 1 }]);
	});

	it('reopening a logged single shows its weight, and Undo there keeps it (rules out reopening empty, or with the bar)', async () => {
		const { h, flow } = await atTheSingle();
		flow.load = 132.5;
		await flow.done();
		const reopened = await reopen(h);
		expect(reopened.step?.movement).toBe('clean_and_jerk');
		expect([reopened.saved?.load, reopened.load]).toEqual([132.5, 132.5]);
		await reopened.undo();
		expect(reopened.load).toBe(132.5);
	});

	it('a Skip pressed while Done is still saving does not show the single as the first deadlift set (rules out a save landing on the step moved to)', async () => {
		const { flow, store } = await atTheSingle();
		flow.load = 135;
		const saving = flow.done();
		flow.skip();
		await saving;
		expect(await store.entries()).toMatchObject([{ movement: 'clean_and_jerk', load: 135 }]);
		expect(flow.saved === undefined || flow.saved.movement === flow.step?.movement).toBe(true);
	});
});

describe('the CrossFit Total third attempt', () => {
	const total = plannedSessions.find((s) => s.id === 'evo5-w12-mon')!;

	async function atSquatThird() {
		const h = harness(total);
		const flow = h.flow();
		await flow.resume();
		for (let i = 0; i < 6; i++) {
			await flow.done();
			flow.advance();
		}
		expect(flow.step).toMatchObject({ movement: 'back_squat', enterLoad: true, caption: 'Attempt 3' });
		return { h, flow, store: await h.store };
	}

	it('starts empty, saves nothing without a weight, then saves the weight typed (rules out a prefilled cap, or attempt 2 carried over)', async () => {
		const { flow, store } = await atSquatThird();
		expect(flow.load).toBeUndefined();
		await flow.done();
		expect(await store.entries()).toHaveLength(6);
		flow.load = 257.5;
		await flow.done();
		expect((await store.entries()).filter((r) => r.load === 257.5)).toMatchObject([{ movement: 'back_squat', reps: 1 }]);
	});

	it('skipped, logs nothing, goes to the first press set and stays skipped after a reload (rules out a zero record, or jumping past the press)', async () => {
		const { h, flow, store } = await atSquatThird();
		flow.skip();
		expect(flow.step).toMatchObject({ movement: 'shoulder_press', load: 65 });
		expect(await store.entries()).toHaveLength(6);
		await flow.done();
		flow.advance();
		const reloaded = h.flow();
		await reloaded.resume();
		expect(reloaded.step).toMatchObject({ movement: 'shoulder_press' });
		expect((await store.entries()).filter((r) => r.movement === 'back_squat')).toHaveLength(6);
	});
});

