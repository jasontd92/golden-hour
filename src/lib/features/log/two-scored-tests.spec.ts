import 'fake-indexeddb/auto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import { hasCap, scoredPrescriptions } from './session-step.ts';
import { openLogStore } from './store.ts';

// why: a frozen copy of the weeks as served on 2026-12-16 (the head coach's rewrite if there was one, else plan/), so the claims prove the app's cap rule, not what the coach writes later; the live coach once capped the Mile and this spec refused the week
const frozen = 'scripts/fixtures/served-2026-12-16';
function served(week: number, date: string): PlanSession {
	const name = `week-${String(week).padStart(2, '0')}.json`;
	const file = [`${frozen}/head-coach/weeks/${name}`, `${frozen}/plan/${name}`].find((f) => existsSync(f))!;
	const session = PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8'))).find((s) => s.date === date);
	if (!session) throw new Error(`no frozen session on ${date}`);
	return session;
}

const graceDay = served(13, '2027-02-27');
const fran = served(2, '2026-12-07');
const mile = served(4, '2026-12-23');
const week8FourHundred = served(8, '2027-01-20');
const tenK = served(12, '2027-02-20');
const at = (session: PlanSession, blockName: string) => {
	const blockIndex = session.blocks.findIndex((b) => b.name === blockName);
	const prescriptionIndex = session.blocks[blockIndex]!.prescriptions.findIndex((p) => p.kind === 'forTime');
	return { blockIndex, prescriptionIndex };
};
const fourHundred = at(graceDay, '400 test');
const grace = at(graceDay, 'Grace');

let dbCount = 0;
function flowFor(session: PlanSession) {
	const store = openLogStore(`two-scored-tests-${dbCount++}`);
	const make = () =>
		new LogFlow(session, {
			store: () => store,
			deviceId: () => 'device-1',
			recallRest: () => undefined,
			keepRest: () => {},
			saved: () => {},
			now: () => new Date(`${session.date}T09:00:00Z`)
		});
	return { store, make };
}

async function toSessionStep(flow: LogFlow): Promise<void> {
	await flow.resume();
	for (let i = 0; i < 60 && !flow.onSession; i++) {
		if (!flow.saved) await flow.done();
		flow.advance();
	}
	expect(flow.onSession).toBe(true);
}

describe('claim: week 13 Saturday (400 test + Grace) has two scored tests, the 400 first', () => {
	it('the frozen session lists run-400m and grace, and its scored prescriptions are the 400 then Grace, both for time (rules out scoredPrescriptions keeping only the first test, or listing them out of block order)', () => {
		expect(graceDay.tests).toEqual(['run-400m', 'grace']);
		expect(scoredPrescriptions(graceDay)).toEqual([
			{ ...fourHundred, type: 'time' },
			{ ...grace, type: 'time' }
		]);
	});
});

describe('claim: "Hit the cap" is offered only for a for-time workout with a time cap', () => {
	const capOf = (session: PlanSession) => scoredPrescriptions(session).map((scored) => hasCap(session, scored));

	it('Grace (10 min cap) and Fran (10 min cap) can be capped; the 400 on Feb 27 cannot (rules out a cap on every for-time score)', () => {
		expect(capOf(graceDay)).toEqual([false, true]);
		expect(capOf(fran)).toEqual([true]);
	});

	it('the Mile (Dec 23), the week 8 400 (Jan 20) and the 10k (Feb 20) have no cap (rules out "Hit the cap" on a timed run)', () => {
		for (const session of [mile, week8FourHundred, tenK]) expect(capOf(session), session.title).toEqual([false]);
	});

	it('a flow on the Mile offers no cap and toggleCap leaves the time a time (rules out a hidden-but-live cap on a run)', async () => {
		const { make } = flowFor(mile);
		const flow = make();
		await toSessionStep(flow);
		expect(flow.canCap).toBe(false);
		flow.toggleCap();
		expect(flow.capped).toBe(false);
		expect(flow.scored?.type).toBe('time');
	});
});

describe('claim: a day with two scored tests records both, the first in score and the rest in otherScores', () => {
	it('400 1:12 and Grace 5:12 at RPE 9 save as score {400, 72 s} and otherScores [{Grace, 312 s}] (rules out one field that saves only the 400, or Grace written over the 400)', async () => {
		const { store, make } = flowFor(graceDay);
		const flow = make();
		await toSessionStep(flow);
		expect(flow.canCap).toBe(false);
		expect(flow.others).toEqual([{ ...grace, type: 'time' }]);
		expect(flow.canCapOther(0)).toBe(true);
		flow.score = '1:12';
		flow.otherScoreTexts[0] = '5:12';
		flow.sessionRpe = 9;
		await flow.done();
		const [saved, ...more] = (await (await store).sessions()).values();
		expect(more).toEqual([]);
		expect(saved?.rpe).toBe(9);
		expect(saved?.score).toEqual({ ...fourHundred, type: 'time', value: 72 });
		expect(saved?.otherScores).toEqual([{ ...grace, type: 'time', value: 312 }]);
	});

	it('reopening the day restores both scores in their own fields (rules out a reload that keeps only the first score)', async () => {
		const { make } = flowFor(graceDay);
		const flow = make();
		await toSessionStep(flow);
		flow.score = '1:12';
		flow.otherScoreTexts[0] = '5:12';
		flow.sessionRpe = 9;
		await flow.done();
		const reopened = make();
		await reopened.resume();
		expect(reopened.onSession).toBe(true);
		expect(reopened.score).toBe('1:12');
		expect(reopened.otherScoreTexts).toEqual(['5:12']);
	});

	it("Grace's own Hit the cap turns only Grace to reps: 87 reps save as otherScores type reps, the 400 stays a time, and a reload keeps Grace capped (rules out the cap applied to the 400, or reps saved as a time)", async () => {
		const { store, make } = flowFor(graceDay);
		const flow = make();
		await toSessionStep(flow);
		flow.otherScoreTexts[0] = '9:58';
		flow.toggleOtherCap(0);
		expect(flow.othersCapped).toEqual([true]);
		expect(flow.others[0]?.type).toBe('reps');
		expect(flow.otherScoreTexts[0]).toBe('');
		expect(flow.scored?.type).toBe('time');
		flow.score = '1:10';
		flow.otherScoreTexts[0] = '87';
		flow.sessionRpe = 9;
		await flow.done();
		const [saved] = (await (await store).sessions()).values();
		expect(saved?.score).toEqual({ ...fourHundred, type: 'time', value: 70 });
		expect(saved?.otherScores).toEqual([{ ...grace, type: 'reps', value: 87 }]);

		const reopened = make();
		await reopened.resume();
		expect(reopened.othersCapped).toEqual([true]);
		expect(reopened.otherScoreTexts).toEqual(['87']);
	});

	it('an invalid Grace time ("5:75") holds the save (rules out a bad second score saved or silently dropped)', async () => {
		const { store, make } = flowFor(graceDay);
		const flow = make();
		await toSessionStep(flow);
		flow.score = '1:12';
		flow.otherScoreTexts[0] = '5:75';
		flow.sessionRpe = 9;
		expect(flow.otherScoresInvalid).toBe(true);
		await flow.done();
		expect([...(await (await store).sessions()).values()]).toEqual([]);
	});

	it('Grace alone, the 400 left blank, is kept: no score, otherScores [Grace] (rules out the second score dropped when the first is empty)', async () => {
		const { store, make } = flowFor(graceDay);
		const flow = make();
		await toSessionStep(flow);
		flow.otherScoreTexts[0] = '5:12';
		flow.sessionRpe = 9;
		await flow.done();
		const [saved] = (await (await store).sessions()).values();
		expect(saved?.score).toBeUndefined();
		expect(saved?.otherScores).toEqual([{ ...grace, type: 'time', value: 312 }]);
	});
});

describe('claim: a session with one scored test behaves as before, with no otherScores', () => {
	it('Fran 4:43 at RPE 8 saves score only, and the record has no otherScores key (rules out an empty otherScores array on every session)', async () => {
		const { store, make } = flowFor(fran);
		const flow = make();
		await toSessionStep(flow);
		expect(flow.others).toEqual([]);
		flow.score = '4:43';
		flow.sessionRpe = 8;
		await flow.done();
		const [saved] = (await (await store).sessions()).values();
		expect(saved?.score).toMatchObject({ type: 'time', value: 283 });
		expect(saved).not.toHaveProperty('otherScores');
	});
});
