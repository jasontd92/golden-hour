import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanSession, PlanWeek, restProblems, saysRestOrAlternation, type Block, type Prescription } from './plan.ts';

const readWeek = (file: string) => PlanWeek.parse(JSON.parse(readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')));
// why: a frozen copy of the coach week served on 2026-12-16; the rule is proved on it, and the live weeks' rest is covered by the loader invariant in src/lib/server/plan-rest.spec.ts
const live = readWeek('scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json');
const v1 = readWeek('team/head-coach/samples/week-02-travel-v1.json');
const dec8 = live.find((s) => s.date === '2026-12-08')!;
const trunk = dec8.blocks.find((b) => b.name === 'Trunk')!;

const withTrunk = (change: (block: Block) => Block): PlanSession =>
	PlanSession.parse({ ...dec8, blocks: dec8.blocks.map((b) => (b.name === 'Trunk' ? change(b) : b)) });
const stripped = (b: Block): Block => {
	const { restSeconds: _r, alternate: _a, ...rest } = b;
	return rest;
};
const vUps: Prescription = { kind: 'fixedSets', movement: 'v_up', sets: 3, reps: 15, repsTo: 20 };
const plank: Prescription = { kind: 'fixedSets', movement: 'plank', sets: 3, reps: 1, caption: '60 s hold' };

describe('claim: restProblems requires rest on every set prescription of a block with loggable sets', () => {
	it('the frozen Dec 8 Trunk (alternate, restSeconds 45, no rest text) has no problems (positive control; rules out a check that rejects the correct form)', () => {
		expect(trunk).toMatchObject({ alternate: true, restSeconds: 45 });
		expect(restProblems(dec8)).toEqual([]);
	});

	it('Trunk with no restSeconds and not alternate is one problem, naming the date and block (rules out a block-level rest being optional, or a message the model cannot act on)', () => {
		const problems = restProblems(withTrunk(stripped));
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain('2026-12-08');
		expect(problems[0]).toContain('Trunk');
	});

	it('no block rest, but every set prescription carries its own: no problem (rules out demanding a block field when each prescription has rest)', () => {
		const own = withTrunk((b) => ({ ...stripped(b), prescriptions: [{ ...vUps, restSeconds: 30 }, { ...plank, restSeconds: 60 }] }));
		expect(restProblems(own)).toEqual([]);
	});

	it('no block rest and only one of two set prescriptions carries rest: a problem (rules out "some rest anywhere in the block" counting as enough)', () => {
		const half = withTrunk((b) => ({ ...stripped(b), prescriptions: [{ ...vUps, restSeconds: 30 }, plank] }));
		expect(restProblems(half).length).toBeGreaterThan(0);
	});

	it('maxReps is loggable: a lone max-reps block with no rest is a problem, and with restSeconds is not (rules out only percentSets and fixedSets counting)', () => {
		const max = (extra: Partial<Block>) => withTrunk((b) => ({ ...stripped(b), ...extra, prescriptions: [{ kind: 'maxReps', movement: 'push_up' }] }));
		expect(restProblems(max({})).length).toBeGreaterThan(0);
		expect(restProblems(max({ restSeconds: 60 }))).toEqual([]);
	});

	it('blocks with no loggable sets (Easy run steady, Cool-down free text, the Dec 9 800 m intervals, Dec 7 Fran for time) need no rest (rules out requiring rest on every block)', () => {
		for (const date of ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-12']) {
			const session = live.find((s) => s.date === date)!;
			const unrested = session.blocks.filter((b) => b.restSeconds === undefined);
			expect(unrested.length, date).toBeGreaterThan(0);
			expect(restProblems(session), date).toEqual([]);
		}
	});
});

describe('claim: alternate needs two or more set prescriptions', () => {
	it('Trunk alternate with only the v-ups left is a problem (rules out accepting a round of one)', () => {
		expect(restProblems(withTrunk((b) => ({ ...b, prescriptions: [vUps] }))).length).toBeGreaterThan(0);
	});

	it('Trunk alternate with v-ups, plank and a free-text cue (two set prescriptions) is fine (rules out counting free text as a set prescription, or requiring exactly the prescription count to be 2)', () => {
		expect(restProblems(withTrunk((b) => ({ ...b, prescriptions: [vUps, plank, { kind: 'freeText', text: 'Breathe out on the way up.' }] })))).toEqual([]);
	});
});

describe('claim: text that states rest or alternation is a problem, wherever it sits in the block', () => {
	const cases: [string, (b: Block) => Block][] = [
		['free text "Alternate v-ups and plank, 45 s rest." (the old Dec 8 line)', (b) => ({ ...b, prescriptions: [...b.prescriptions, { kind: 'freeText', text: 'Alternate v-ups and plank, 45 s rest.' }] })],
		['free text "45 s rest"', (b) => ({ ...b, prescriptions: [...b.prescriptions, { kind: 'freeText', text: 'Keep it moving, 45 s rest.' }] })],
		['notes "FSL 60-90 s rest." (the old Dec 10 notes)', (b) => ({ ...b, notes: 'Top set is a rep PR attempt, one clean rep left in the tank. FSL 60-90 s rest.' })],
		['notes "rest 60-90 s"', (b) => ({ ...b, notes: 'Controlled reps, rest 60-90 s.' })],
		['notes "Alternate, 60 s rest." (the old Dec 10 bench + row notes)', (b) => ({ ...b, notes: 'Alternate, 60 s rest. Last two sets within 1-2 reps of failure.' })],
		['notes "Alternate the two" (alternation alone)', (b) => ({ ...b, notes: 'Alternate the two.' })],
		['a detail labelled Rest "Main sets 2 min. Back-off sets 60-90 s." (the old Dec 7 detail)', (b) => ({ ...b, detail: [{ label: 'Rest', text: 'Main sets 2 min. Back-off sets 60-90 s.' }] })],
		['a detail labelled Rest with no number, "As needed."', (b) => ({ ...b, detail: [{ label: 'Rest', text: 'As needed.' }] })]
	];
	for (const [what, change] of cases) {
		it(`${what} (rules out reading only one text field, or only one phrasing)`, () => {
			const problems = restProblems(withTrunk(change));
			expect(problems.length).toBeGreaterThan(0);
			expect(problems.every((p) => p.includes('2026-12-08') && p.includes('Trunk'))).toBe(true);
		});
	}

	it('a block with no loggable sets that states rest is still a problem: Dec 8 Cool-down "Walk, rest 60 s" (rules out checking text only on set blocks)', () => {
		const session = PlanSession.parse({
			...dec8,
			blocks: dec8.blocks.map((b) => (b.name === 'Cool-down' ? { ...b, notes: 'Walk, then rest 60 s.' } : b))
		});
		expect(restProblems(session).length).toBeGreaterThan(0);
	});

	it('text with a duration that is not rest, or "rest" with no duration, is not a problem: "Hold 60 s", "Still unwell: rest, the whole session; dropped, not made up.", the frozen Trunk notes (rules out matching any number of seconds, or the bare word)', () => {
		for (const text of ['Hold 60 s at the top.', 'Still unwell: rest, the whole session; dropped, not made up.', 'Controlled reps; last set of each within 1-2 reps of failure.']) {
			expect(restProblems(withTrunk((b) => ({ ...b, notes: text }))), text).toEqual([]);
		}
	});

	it('a detail with another label that mentions a duration is not a problem: Scaling "One rep fewer per set" and "Breathe 5 s at the top" (rules out every detail counting as rest)', () => {
		expect(restProblems(withTrunk((b) => ({ ...b, detail: [{ label: 'Scaling', text: 'One rep fewer per set. Breathe 5 s at the top.' }] })))).toEqual([]);
	});
});

describe('claim: rest said in words (no digits) is a problem too, wherever it sits in the block', () => {
	const said = ['Rest two minutes between sets.', 'Rest as needed between sets.', 'Keep moving; rest between rounds.', 'Push, then pull; rest after each pair.'];
	const places: [string, (text: string) => (b: Block) => Block][] = [
		['free text', (text) => (b) => ({ ...b, prescriptions: [...b.prescriptions, { kind: 'freeText', text }] })],
		['notes', (text) => (b) => ({ ...b, notes: text })],
		['a Pacing detail', (text) => (b) => ({ ...b, detail: [{ label: 'Pacing', text }] })]
	];
	for (const text of said) {
		for (const [where, put] of places) {
			it(`"${text}" in ${where} is a problem naming the day and block (rules out a check that needs digits to see rest)`, () => {
				const problems = restProblems(withTrunk(put(text)));
				expect(problems.length).toBeGreaterThan(0);
				expect(problems.some((p) => p.includes('2026-12-08 Trunk') && p.includes(text))).toBe(true);
			});
		}
	}

	it('rest that is not between-set rest is not a problem: "Hold 60 s", "Still unwell: rest, the whole session", "rest day tomorrow" (rules out flagging the bare word "rest")', () => {
		for (const text of ['Hold 60 s at the top.', 'Still unwell: rest, the whole session; dropped, not made up.', 'Easy today; rest day tomorrow.']) {
			for (const [where, put] of places) {
				expect(restProblems(withTrunk(put(text))), `${text} in ${where}`).toEqual([]);
			}
		}
	});

	it('saysRestOrAlternation agrees: true for "Rest two minutes between sets.", false for "rest day tomorrow" (rules out the Today screen and the plan check reading text differently)', () => {
		const trunkWithNotes = (notes: string) => ({ ...trunk, notes });
		expect(saysRestOrAlternation(trunkWithNotes('Rest two minutes between sets.'))).toBe(true);
		expect(saysRestOrAlternation(trunkWithNotes('Easy today; rest day tomorrow.'))).toBe(false);
	});
});

describe('claim: real head-coach weeks, frozen', () => {
	it('the frozen coach week 2 has no rest problems on any day (positive control on a whole real week; rules out a check that flags the fields-only form somewhere other than Trunk)', () => {
		expect(live.flatMap(restProblems)).toEqual([]);
	});

	it('the frozen v1 week 2 (rest in notes and free text, no fields) has problems on Dec 7, 8 and 11 (rules out a check that passes the pre-change shape)', () => {
		const problems = v1.flatMap(restProblems);
		for (const at of ['2026-12-07 Back squat', '2026-12-08 Trunk', '2026-12-11 Deadlift']) {
			expect(problems.some((p) => p.includes(at)), at).toBe(true);
		}
	});
});
