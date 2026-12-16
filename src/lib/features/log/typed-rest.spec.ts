import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
// why: a frozen copy of the head coach's week 2 as served on 2026-12-16, so these prove how the log rests, not what the coach writes next
import headCoachWeek2 from '../../../../scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json' with { type: 'json' };
import { PlanSession, PlanWeek } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import type { Rest } from './rest.ts';
import { logSteps } from './steps.ts';
import { openLogStore, type LogStore } from './store.ts';

const live = PlanWeek.parse(headCoachWeek2);
const dec7 = live.find((s) => s.date === '2026-12-07')!;
const dec8 = live.find((s) => s.date === '2026-12-08')!;
const trunkAt = dec8.blocks.findIndex((b) => b.name === 'Trunk');
const squatAt = dec7.blocks.findIndex((b) => b.name === 'Back squat');

const t0 = Date.parse('2026-12-08T17:00:00Z');
let dbCount = 0;
function harness(session: PlanSession) {
	const store = openLogStore(`typed-rest-${dbCount++}`);
	let rest: Rest | undefined;
	let syncs = 0;
	let now = t0;
	const flow = () =>
		new LogFlow(session, {
			store: () => store,
			deviceId: () => 'device-1',
			recallRest: () => rest,
			keepRest: (next) => (rest = next),
			saved: () => syncs++,
			now: () => new Date(now)
		});
	return { store: store as Promise<LogStore>, flow, rest: () => rest, syncs: () => syncs, tick: (ms: number) => (now += ms) };
}

async function walkToBlock(flow: LogFlow, blockIndex: number) {
	await flow.resume();
	while (flow.step && flow.step.blockIndex !== blockIndex) {
		await flow.done();
		flow.advance();
	}
	expect(flow.step?.blockIndex).toBe(blockIndex);
}

async function restsThroughBlock(session: PlanSession, blockIndex: number) {
	const h = harness(session);
	const flow = h.flow();
	await walkToBlock(flow, blockIndex);
	const seen: string[] = [];
	while (flow.step?.blockIndex === blockIndex) {
		await flow.done();
		const at = `${flow.step.prescriptionIndex}.${flow.step.setIndex}`;
		if (flow.restEndsAt === undefined) {
			expect(h.rest(), at).toBeUndefined();
			seen.push(`${at} none`);
		} else {
			expect(h.rest(), at).toMatchObject({ entryId: flow.saved?.id, endsAt: flow.restEndsAt });
			seen.push(`${at} ${(flow.restEndsAt - t0) / 1000}`);
		}
		flow.advance();
	}
	return seen;
}

describe('claim: Dec 8 Trunk is alternate with 45 s rest after each round (frozen head-coach week 2)', () => {
	it('precondition: the frozen block carries the fields and no rest or alternation text, so the flow claims below test the fields alone (rules out a fixture whose text could explain the rests)', () => {
		const trunk = dec8.blocks[trunkAt]!;
		expect(trunk).toMatchObject({ alternate: true, restSeconds: 45 });
		expect(trunk.prescriptions.map((p) => p.kind)).toEqual(['fixedSets', 'fixedSets']);
		expect(JSON.stringify(trunk)).not.toMatch(/alternate v-ups|45 s rest/i);
	});

	it('the log flow runs V-up 1, plank 1, V-up 2, plank 2, V-up 3, plank 3 (rules out all v-ups then all planks)', () => {
		const steps = logSteps(dec8).filter((s) => s.blockIndex === trunkAt);
		expect(steps.map((s) => `${s.prescriptionIndex}.${s.setIndex}`)).toEqual(['0.0', '1.0', '0.1', '1.1', '0.2', '1.2']);
	});

	it('45 s rest after each plank, none after a V-up (rules out rest inside a round, a 90 s default, or a count-up after the first set of a round)', async () => {
		expect(await restsThroughBlock(dec8, trunkAt)).toEqual(['0.0 none', '1.0 45', '0.1 none', '1.1 45', '0.2 none', '1.2 45']);
	});
});

describe('claim: back-off sets rest their own way (frozen Dec 7 Back squat: block 120, back-off percentSets 60)', () => {
	it('precondition, the frozen data: block restSeconds 120, back-off prescription restSeconds 60, no Rest detail (rules out the rest staying in a detail)', () => {
		const squat = dec7.blocks[squatAt]!;
		expect(squat.restSeconds).toBe(120);
		expect(squat.prescriptions.map((p) => (p.kind === 'percentSets' ? p.restSeconds : p.kind))).toEqual([undefined, 60, 'freeText']);
		expect(squat.detail?.some((d) => d.label.toLowerCase() === 'rest') ?? false).toBe(false);
	});

	it('three main sets rest 120 s each, three back-off sets 60 s each (rules out the block rest overriding the prescription, or the reverse)', async () => {
		expect(await restsThroughBlock(dec7, squatAt)).toEqual(['0.0 120', '0.1 120', '0.2 120', '1.0 60', '1.1 60', '1.2 60']);
	});

	it('Dec 10 Shoulder press and Dec 11 Deadlift step rests: 120 on main sets, 60 on back-off (rules out only Monday carrying the override)', () => {
		for (const [date, name] of [['2026-12-10', 'Shoulder press'], ['2026-12-11', 'Deadlift']] as const) {
			const session = live.find((s) => s.date === date)!;
			const at = session.blocks.findIndex((b) => b.name === name);
			const rests = logSteps(session).filter((s) => s.blockIndex === at).map((s) => `${s.prescriptionIndex}:${s.restSeconds}`);
			expect(rests, name).toEqual(['0:120', '0:120', '0:120', '1:60', '1:60', '1:60', '1:60', '1:60']);
		}
	});
});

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
const fran = PlanSession.parse({
	id: 'evo5-w02-wed',
	signedBy: ['glassman'],
	date: '2026-12-09',
	week: 2,
	title: 'Fran',
	why: 'Benchmark.',
	location: 'rec',
	blocks: [{ name: 'Fran', kind: 'metcon', minutes: 10, hard: true, prescriptions: [{ kind: 'forTime', rounds: 3, movements: [{ movement: 'thruster', reps: 21, load: 95 }] }] }]
});

async function savedSession(session: PlanSession, opts: { rpe: number; score?: string; note?: string }) {
	const h = harness(session);
	const flow = h.flow();
	await flow.resume();
	expect(flow.onSession).toBe(true);
	flow.sessionRpe = opts.rpe;
	if (opts.score) flow.score = opts.score;
	flow.note = opts.note ?? '';
	await flow.done();
	expect(flow.savedSession).toBeDefined();
	return { h, flow, first: flow.savedSession! };
}
const sessionsIn = async (h: ReturnType<typeof harness>) => [...(await (await h.store).sessions()).values()];

describe('claim: a note can be added, edited or removed after the session is saved', () => {
	it('saveNote replaces the record with the trimmed note: same id, next revision, same rpe, score and loggedAt (rules out a second record, a lost score, or a new loggedAt)', async () => {
		const { h, flow, first } = await savedSession(fran, { rpe: 8, score: '4:05' });
		expect(first.note).toBeUndefined();
		h.tick(3_600_000);
		flow.note = '  grip went in round 2  ';
		await flow.saveNote();
		const all = await sessionsIn(h);
		expect(all).toHaveLength(1);
		expect(all[0]).toMatchObject({
			id: first.id,
			revision: first.revision + 1,
			rpe: 8,
			score: first.score,
			loggedAt: first.loggedAt,
			note: 'grip went in round 2'
		});
		expect(flow.savedSession).toMatchObject({ id: first.id, note: 'grip went in round 2' });
	});

	it('the note survives a reload: a new flow on the same store resumes with the saved session and its note (rules out a note held only in memory)', async () => {
		const { h, flow } = await savedSession(easyRun, { rpe: 4 });
		flow.note = 'Legs fresh';
		await flow.saveNote();
		const reopened = h.flow();
		await reopened.resume();
		expect(reopened.savedSession?.note).toBe('Legs fresh');
		expect(reopened.note).toBe('Legs fresh');
	});

	it('editing an existing note replaces it (rules out appending, or keeping the first note)', async () => {
		const { h, flow, first } = await savedSession(easyRun, { rpe: 4, note: 'first' });
		expect(first.note).toBe('first');
		flow.note = 'second';
		await flow.saveNote();
		expect(await sessionsIn(h)).toEqual([expect.objectContaining({ id: first.id, note: 'second', rpe: 4 })]);
	});

	it('emptying the note (whitespace only) removes it from the record, and the session stays saved (rules out storing "" or "   ", or undoing the session)', async () => {
		const { h, flow, first } = await savedSession(easyRun, { rpe: 5, note: 'tired' });
		flow.note = '   ';
		await flow.saveNote();
		const all = await sessionsIn(h);
		expect(all).toHaveLength(1);
		expect(all[0]).toMatchObject({ id: first.id, rpe: 5, loggedAt: first.loggedAt });
		expect(all[0]).not.toHaveProperty('note');
		const reopened = h.flow();
		await reopened.resume();
		expect(reopened.savedSession?.id).toBe(first.id);
		expect(reopened.note).toBe('');
	});

	it('the replaced record is queued for sync (pending) so the note reaches the server (rules out a local-only edit)', async () => {
		const { h, flow, first } = await savedSession(easyRun, { rpe: 4 });
		flow.note = 'Windy';
		await flow.saveNote();
		const pending = await (await h.store).pending(10);
		expect(pending).toEqual(expect.arrayContaining([expect.objectContaining({ id: first.id, note: 'Windy', revision: first.revision + 1 })]));
	});
});
