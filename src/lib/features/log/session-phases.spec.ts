import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { LogFlow } from './flow.svelte.ts';
import { readScore, scoreField } from './session-step.ts';
import { logSteps } from './steps.ts';
import { openLogStore } from './store.ts';

// why: a frozen copy of the head coach's week 2 as served on 2026-12-16 (Fran capped at 10 min on Monday, PR sets marked rateEffort on Thursday and Friday), so these prove the log flow, not what the coach writes next
const week = PlanWeek.parse(JSON.parse(readFileSync('scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json', 'utf8')));
const on = (date: string) => week.find((s) => s.date === date)!;
const franDay = on('2026-12-07');
const thursday = on('2026-12-10');
const fridayAmrap = on('2026-12-11');
let dbCount = 0;

function flowFor(session: PlanSession) {
	const store = openLogStore(`session-phases-${dbCount++}`);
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

describe('claim: per-set effort is asked only on sets whose prescription carries rateEffort', () => {
	const rated = (s: PlanSession) => logSteps(s).filter((step) => step.rateEffort === true);

	it('frozen Thursday: 11 rated steps, the 3 press main sets and the 4 + 4 DB bench and row sets; the 5 FSL press sets are not (rules out rating every set of a rated block, or every percentSets)', () => {
		expect(rated(thursday)).toHaveLength(11);
		const titles = rated(thursday).map((s) => [s.blockIndex, s.prescriptionIndex]);
		const press = thursday.blocks.findIndex((b) => b.name === 'Shoulder press');
		expect(titles.filter(([b]) => b === press)).toEqual([
			[press, 0],
			[press, 0],
			[press, 0]
		]);
		expect(logSteps(thursday).filter((s) => s.blockIndex === press && s.prescriptionIndex === 1).every((s) => !('rateEffort' in s))).toBe(true);
	});

	it('frozen Tuesday rates its 6 Trunk sets; Monday (no rateEffort anywhere) rates none and its steps carry no rateEffort key (rules out a default of rating, or rateEffort: false on every step)', () => {
		expect(rated(on('2026-12-08'))).toHaveLength(6);
		expect(logSteps(franDay).length).toBeGreaterThan(0);
		expect(logSteps(franDay).some((s) => 'rateEffort' in s)).toBe(false);
	});

	it('a set rating chosen on a rated step is saved as that set\'s rpe (rules out the effort kept only on screen)', async () => {
		const { store, make } = flowFor(thursday);
		const flow = make();
		await flow.resume();
		for (let i = 0; i < 60 && !flow.step?.rateEffort; i++) {
			await flow.done();
			flow.advance();
		}
		expect(flow.step?.rateEffort).toBe(true);
		const at = { blockIndex: flow.step!.blockIndex, prescriptionIndex: flow.step!.prescriptionIndex, setIndex: flow.step!.setIndex };
		flow.rpe = 8;
		await flow.done();
		const entries = await (await store).entries();
		expect(entries.find((e) => e.blockIndex === at.blockIndex && e.prescriptionIndex === at.prescriptionIndex && e.setIndex === at.setIndex)?.rpe).toBe(8);
	});
});

describe('claim: a for-time score at or over the cap is whole reps at the cap, saved as type reps', () => {
	it('the reps field reads "Reps at the cap" with a numeric keyboard (rules out reusing the Time field label)', () => {
		expect(scoreField.reps).toMatchObject({ label: 'Reps at the cap', inputmode: 'numeric' });
	});

	it('reads whole reps: "92" is 92, "0" is 0; "92.5", "-3", "4:05" and "5+12" are invalid (rules out accepting a time or rounds+reps as reps)', () => {
		const capped = { blockIndex: 2, prescriptionIndex: 0, type: 'reps' as const };
		expect(readScore('92', capped)).toEqual({ ...capped, value: 92 });
		expect(readScore('0', capped)).toEqual({ ...capped, value: 0 });
		for (const text of ['92.5', '-3', '4:05', '5+12']) expect(readScore(text, capped), text).toBe('invalid');
	});

	it('Fran: Hit the cap switches the score to reps and clears what was typed; 92 reps and RPE 9 save as score type reps, value 92 (rules out saving 92 as a time of 1:32)', async () => {
		const { store, make } = flowFor(franDay);
		const flow = make();
		await toSessionStep(flow);
		expect(flow.canCap).toBe(true);
		expect(flow.scored?.type).toBe('time');
		flow.score = '9:58';
		flow.toggleCap();
		expect(flow.capped).toBe(true);
		expect(flow.scored?.type).toBe('reps');
		expect(flow.score).toBe('');
		flow.score = '92';
		flow.sessionRpe = 9;
		await flow.done();
		const [saved] = (await (await store).sessions()).values();
		expect(saved?.score).toMatchObject({ type: 'reps', value: 92 });
		expect(saved?.rpe).toBe(9);

		const reopened = make();
		await reopened.resume();
		expect(reopened.capped).toBe(true);
		expect(reopened.score).toBe('92');
	});

	it('Finished switches back to a time and clears the reps (rules out a one-way toggle, or reps left in a Time field)', async () => {
		const { make } = flowFor(franDay);
		const flow = make();
		await toSessionStep(flow);
		flow.toggleCap();
		flow.score = '92';
		flow.toggleCap();
		expect(flow.capped).toBe(false);
		expect(flow.scored?.type).toBe('time');
		expect(flow.score).toBe('');
	});

	it('an AMRAP (frozen Friday, rounds+reps) cannot be capped: toggleCap does nothing (rules out reps offered for a score that has no cap)', async () => {
		const { make } = flowFor(fridayAmrap);
		const flow = make();
		await toSessionStep(flow);
		expect(flow.scored?.type).toBe('rounds_reps');
		expect(flow.canCap).toBe(false);
		flow.score = '5+12';
		flow.toggleCap();
		expect(flow.capped).toBe(false);
		expect(flow.scored?.type).toBe('rounds_reps');
		expect(flow.score).toBe('5+12');
	});
});
