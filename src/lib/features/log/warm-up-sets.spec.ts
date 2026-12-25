import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blockProgress, unloggedRecordable } from '#lib/domain/block-progress.ts';
import { dayLog } from '#lib/domain/log.ts';
import { PlanSession, PlanWeek, type Prescription } from '#lib/domain/plan.ts';
import { newSessionLog } from './entry.ts';
import { LogFlow } from './flow.svelte.ts';
import { markBlockDone, remainingSets } from './mark-done.ts';
import { steadyName } from './session-step.ts';
import { stepTitle } from './steps.ts';
import { openLogStore, type LogStore } from './store.ts';

// why: three days of the coach's real week 5 (rehearsal of 2026-12-25), the first to write a warm-up as text plus sets
const week = PlanWeek.parse(JSON.parse(readFileSync('scripts/fixtures/coach-rehearsal-2026-12-25/week-05-warm-up-sets.json', 'utf8')));
const on = (date: string) => week.find((s) => s.date === date)!;
const monday = on('2026-12-28');
const friday = on('2027-01-01');
const boxJumps = monday.blocks[0]!.prescriptions[1]!;
const routineKinds = ['warmup', 'cooldown'] as const;
type Routine = (typeof routineKinds)[number];

const withRoutine = (session: PlanSession, kind: Routine, ...prescriptions: Prescription[]): PlanSession =>
	PlanSession.parse({ ...session, blocks: session.blocks.map((b) => (b.kind === kind ? { ...b, restSeconds: 30, prescriptions } : b)) });

const cases: [string, PlanSession, Routine][] = [
	...week.map((s): [string, PlanSession, Routine] => [`${s.date} as written, sets in the warm-up`, s, 'warmup']),
	['Monday with the same box jumps in the cool-down', withRoutine(monday, 'cooldown', boxJumps), 'cooldown'],
	['Monday with a hold in the warm-up', withRoutine(monday, 'warmup', { kind: 'holdSets', movement: 'plank', sets: 2, seconds: 30 }), 'warmup'],
	['Monday with a steady bike in the warm-up', withRoutine(monday, 'warmup', { kind: 'steady', movement: 'bike', minutes: 5 }), 'warmup'],
	['Friday with a steady bike in the cool-down', withRoutine(friday, 'cooldown', { kind: 'steady', movement: 'bike', minutes: 5 }), 'cooldown'],
	['Friday with an EMOM in the warm-up', withRoutine(friday, 'warmup', { kind: 'emom', minutes: 5, movements: [{ movement: 'burpee', reps: 3 }] }), 'warmup']
];

let dbs = 0;
const fresh = () => openLogStore(`warm-up-sets-${dbs++}`);
const at = (session: PlanSession) => new Date(`${session.date}T16:00:00Z`);

async function open(session: PlanSession, store: LogStore, past = false): Promise<LogFlow> {
	const flow = new LogFlow(session, {
		store: () => Promise.resolve(store),
		deviceId: () => 'device-1',
		recallRest: () => undefined,
		keepRest: () => undefined,
		saved: () => undefined,
		now: () => at(session),
		past
	});
	await flow.resume();
	return flow;
}

const place = (flow: LogFlow) => (flow.piece ? flow.piece.name : flow.step ? stepTitle(flow.step) : 'Session');

async function walk(flow: LogFlow): Promise<string[]> {
	const stops: string[] = [];
	for (let i = 0; i < 60; i++) {
		if (!flow.piece && flow.onSession) return stops;
		if (flow.piece) {
			stops.push(flow.piece.name);
			flow.passPiece();
		} else {
			stops.push(`block ${flow.step!.blockIndex}`);
			await flow.done();
			flow.advance();
		}
	}
	throw new Error(`never left the guide; last at ${place(flow)}`);
}

async function progress(session: PlanSession, store: LogStore) {
	return blockProgress(session, dayLog([...(await store.entries()), ...(await store.sessions()).values()], session.date));
}

describe('claim: a warm-up or cool-down with sets or a timed piece is never a step in the log guide', () => {
	it.each([
		['2026-12-28', 'Back squat · 1 of 2'],
		['2026-12-29', 'Shoulder press · 1 of 2'],
		['2027-01-01', 'Deadlift · 1 of 2']
	])('%s opens on its first work set, today and as a past day (rules out opening on "Box jump · 1 of 4")', async (date, first) => {
		for (const past of [false, true]) expect(place(await open(on(date), await fresh(), past))).toBe(first);
	});

	it.each(cases)('%s: walked to the end, no step belongs to it and every set of the work is still walked (rules out skipping only the first block, only sets, only warm-ups, or dropping work with it)', async (_, session, kind) => {
		const routine = session.blocks.findIndex((b) => b.kind === kind);
		const stops = await walk(await open(session, await fresh()));
		expect(stops).not.toContain(session.blocks[routine]!.name);
		expect(stops).not.toContain(`block ${routine}`);
		const workSets = session.blocks.filter((b) => b.kind === 'strength').flatMap((b) => b.prescriptions).reduce((n, p) => n + (p.kind === 'percentSets' ? p.sets.length : p.kind === 'fixedSets' ? p.sets : 0), 0);
		expect(stops.filter((s) => s.startsWith('block '))).toHaveLength(workSets);
	});
});

describe('claim: its sets are not unlogged work, and it is not partial once the session is saved', () => {
	it.each(cases)('%s: one unit, open before the save and complete after it, with no set logged (rules out 0/4 on a saved day)', async (_, session, kind) => {
		const routine = session.blocks.findIndex((b) => b.kind === kind);
		const store = await fresh();
		expect((await progress(session, store))[routine]).toEqual({ done: 0, total: 1 });
		await store.saveSession(newSessionLog({ sessionId: session.id, sessionDate: session.date, rpe: 7 }, 'device-1', at(session)));
		expect((await progress(session, store))[routine]).toEqual({ done: 1, total: 1 });
	});

	it('Monday saved with nothing else logged: the squats still read 0 of 3 (rules out completing every block on a save)', async () => {
		const store = await fresh();
		await store.saveSession(newSessionLog({ sessionId: monday.id, sessionDate: monday.date, rpe: 7 }, 'device-1', at(monday)));
		expect((await progress(monday, store))[1]).toEqual({ done: 0, total: 3 });
	});
});

describe('claim: "Mark done" records nothing for it', () => {
	it.each(cases)('%s: nothing to record, nothing stored, while the first work block still records its 3 sets (rules out four box jumps nobody logged)', async (_, session, kind) => {
		const routine = session.blocks.findIndex((b) => b.kind === kind);
		const store = await fresh();
		expect(unloggedRecordable(session.blocks[routine]!, routine, { sets: [], session: undefined })).toBe(0);
		expect(remainingSets(session, routine, [])).toEqual([]);
		expect(await markBlockDone(store, session, routine, 'device-1')).toEqual([]);
		expect(await store.entries()).toEqual([]);
		expect(await markBlockDone(store, session, 1, 'device-1')).toHaveLength(3);
	});
});

describe('claim: the session step asks nothing about a warm-up or cool-down, which stays on Today', () => {
	const steady: Prescription = { kind: 'steady', movement: 'bike', minutes: 5 };
	const amrap: Prescription = { kind: 'amrap', minutes: 5, movements: [{ movement: 'burpee', reps: 5 }] };

	it.each(routineKinds)('Friday has no steady work, so a 5 min bike in its %s asks for no distance or duration (rules out saving a warm-up as the day\'s run)', async (kind) => {
		expect((await open(friday, await fresh())).asksForRun).toBe(false);
		expect((await open(withRoutine(friday, kind, steady), await fresh())).asksForRun).toBe(false);
	});

	it('Monday\'s distance and duration belong to "Easy bike", also with a steady warm-up before it (rules out naming the first steady block of any kind)', () => {
		expect(steadyName(monday)).toBe('Easy bike');
		expect(steadyName(withRoutine(monday, 'warmup', steady))).toBe('Easy bike');
	});

	it.each(routineKinds)('Friday asks for one score, the couplet\'s, also with an AMRAP in its %s (rules out a score field for the warm-up, or the couplet pushed to second)', async (kind) => {
		const flow = await open(withRoutine(friday, kind, amrap), await fresh());
		expect(flow.scored).toMatchObject({ blockIndex: friday.blocks.findIndex((b) => b.name === 'Bike and burpees'), type: 'time' });
		expect(flow.others).toEqual([]);
	});

	it.each(routineKinds)('Friday asks for no station reps, also with timed stations in its %s (rules out a grid of reps for a warm-up)', async (kind) => {
		const stations: Prescription = { kind: 'intervals', rounds: 2, restSeconds: 30, movements: [{ movement: 'burpee', seconds: 30 }, { movement: 'sit_up', seconds: 30 }] };
		expect((await open(withRoutine(friday, kind, stations), await fresh())).stations).toBeUndefined();
	});
});
