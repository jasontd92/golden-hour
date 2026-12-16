import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanSession, PlanWeek, restProblems, saysRestOrAlternation, sessionRpeProblems, type Block } from './plan.ts';

const readWeek = (file: string) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
// why: a frozen copy of the coach week served on 2026-12-16, so the wording rules are proved on real coach text without binding the coach's next week to them
const frozenCoachWeeks = 'scripts/fixtures/served-2026-12-16/head-coach/weeks';
const live = readWeek(`${frozenCoachWeeks}/week-02.json`);
const dec8 = live.find((s) => s.date === '2026-12-08')!;
const trunk = dec8.blocks.find((b) => b.name === 'Trunk')!;
const withTrunk = (change: (block: Block) => Block): PlanSession =>
	PlanSession.parse({ ...dec8, blocks: dec8.blocks.map((b) => (b.name === 'Trunk' ? change(b) : b)) });

const places: [string, (text: string) => (b: Block) => Block][] = [
	['free text', (text) => (b) => ({ ...b, prescriptions: [...b.prescriptions, { kind: 'freeText', text }] })],
	['notes', (text) => (b) => ({ ...b, notes: text })],
	['a Pacing detail', (text) => (b) => ({ ...b, detail: [{ label: 'Pacing', text }] })]
];

describe('claim: rest said as an amount before a gap or "rest/recovery" is a rest problem', () => {
	const said = ['Take a minute between sets.', 'Three minutes between rounds', '2 min of recovery', "a minute's rest"];
	for (const text of said) {
		for (const [where, put] of places) {
			it(`"${text}" in ${where} is a problem naming Dec 8 Trunk and quoting the text (rules out a check that only sees "rest" followed by an amount)`, () => {
				const problems = restProblems(withTrunk(put(text)));
				expect(problems.some((p) => p.includes('2026-12-08 Trunk') && p.includes(text))).toBe(true);
			});
		}
		it(`saysRestOrAlternation is true for "${text}" (rules out Today still rendering a rest line beside the coach's own words)`, () => {
			expect(saysRestOrAlternation({ ...trunk, notes: text })).toBe(true);
		});
	}

	it('"Take a minute to set up the bar" is no problem and not rest to Today (rules out flagging any amount of time)', () => {
		const text = 'Take a minute to set up the bar.';
		for (const [where, put] of places) expect(restProblems(withTrunk(put(text))), where).toEqual([]);
		expect(saysRestOrAlternation({ ...trunk, notes: text })).toBe(false);
	});

	for (const text of ['Cool down: 5 min recovery jog', 'Easy 20 min recovery spin']) {
		it(`"${text}" is recovery as an activity: no rest problem and not rest to Today (rules out "<amount> recovery" counting as stated rest)`, () => {
			for (const [where, put] of places) expect(restProblems(withTrunk(put(text))), where).toEqual([]);
			expect(saysRestOrAlternation({ ...trunk, notes: text })).toBe(false);
		});
	}
});

describe("claim: the day's RPE in text is a session RPE problem in more phrasings", () => {
	const said = [
		'Session RPE 7.',
		'Session RPE 10.',
		'Planned session RPE 7.',
		'Day RPE 6',
		'RPE 8 on the day',
		'RPE 9 for the day',
		'Planned session RPE (whole day): 9'
	];
	for (const text of said) {
		for (const [where, put] of places) {
			it(`"${text}" in ${where} is one problem quoting the text, beside the rpe field (rules out only "RPE n for the day" counting)`, () => {
				const session = withTrunk(put(text));
				expect(session.rpe).toBe(3);
				const problems = sessionRpeProblems(session);
				expect(problems).toHaveLength(1);
				expect(problems[0]).toContain('2026-12-08');
				expect(problems[0]).toContain(text);
			});
		}
	}

	it('"Log miles, minutes, average pace and session RPE." is no problem (rules out flagging the words "session RPE" without a number)', () => {
		for (const [where, put] of places) expect(sessionRpeProblems(withTrunk(put('Log miles, minutes, average pace and session RPE.'))), where).toEqual([]);
	});

	const notTargets: [string, string][] = [
		['Log session RPE 1–10 after the run', 'a 1–10 scale (en dash) read as a target of 1'],
		['Rate overall RPE 1-10 at the end', 'a 1-10 scale (hyphen) read as a target of 1'],
		["RPE 8 for the session's top set", '"for the session" matched without seeing the possessive'],
		['Skied yesterday or today at session RPE 5 or more', 'a condition ("5 or more") read as a target']
	];
	for (const [text, wrong] of notTargets) {
		it(`"${text}" is no session RPE problem (rules out ${wrong})`, () => {
			for (const [where, put] of places) expect(sessionRpeProblems(withTrunk(put(text))), where).toEqual([]);
		});
	}
});

describe('claim: real coach text passes the wider wording', () => {
	const coachWeeks = readdirSync(frozenCoachWeeks).filter((f) => /^week-\d+\.json$/.test(f));

	it('every frozen head-coach week has no rest or session RPE problems (rules out the wider wording flagging the coach\'s real text)', () => {
		expect(coachWeeks.length).toBeGreaterThan(0);
		for (const file of coachWeeks) {
			const week = readWeek(`${frozenCoachWeeks}/${file}`);
			expect(week.flatMap(restProblems), file).toEqual([]);
			expect(week.flatMap(sessionRpeProblems), file).toEqual([]);
		}
	});
});
