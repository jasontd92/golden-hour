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
		expect(flow.restEndsAt).toBe(t0 + 90_000);
		expect(h.rest()).toEqual({ sessionDate: '2027-01-18', entryId: saved?.id, endsAt: t0 + 90_000 });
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
		expect(flow.next).toBe('175 × 5');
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

	it('after the last set comes the Session step, scored when the session has a for-time block', async () => {
		const h = harness(pullUpsThenFran);
		const flow = h.flow();
		await flow.resume();
		await flow.done();
		flow.advance();
		await flow.done();
		expect(flow.next).toBe('Session');
		flow.advance();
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

