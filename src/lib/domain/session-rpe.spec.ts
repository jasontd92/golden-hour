import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isContingency, PlanSession, PlanWeek, Prescription, sessionRpeProblems, type Block } from './plan.ts';

const read = (file: string) => JSON.parse(readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')) as unknown;
const live = PlanWeek.parse(read('head-coach/weeks/week-02.json'));
const committee = PlanWeek.parse(read('plan/week-02.json'));
const day = (sessions: PlanSession[], date: string) => sessions.find((s) => s.date === date)!;
const liveMonday = day(live, '2026-12-07');
const committeeMonday = day(committee, '2026-12-07');
const fran = (s: PlanSession) => s.blocks.find((b) => b.name === 'Fran')!;
const withBlock = (session: PlanSession, name: string, change: (b: Block) => Block) =>
	PlanSession.parse({ ...session, blocks: session.blocks.map((b) => (b.name === name ? change(b) : b)) });
const { rpe: _rpe, ...noRpe } = liveMonday;

describe('claim: the planned whole-day RPE is a structured PlanSession field rpe, an integer 1-10', () => {
	it('1 and 10 parse; 0, 11, 7.5 and "9" are refused (rules out an unbounded number, a float, or a string field)', () => {
		for (const rpe of [1, 10]) expect(PlanSession.safeParse({ ...liveMonday, rpe }).success, String(rpe)).toBe(true);
		for (const rpe of [0, 11, 7.5, '9']) expect(PlanSession.safeParse({ ...liveMonday, rpe }).success, String(rpe)).toBe(false);
	});

	it('is optional to parse: a session without rpe still parses (rules out the loader rejecting the 55 generated sessions that state none)', () => {
		expect(PlanSession.safeParse(noRpe).success).toBe(true);
	});

	it('the committed JSON schema describes it, as an integer from 1 to 10, so the head coach model knows what it is (rules out an undocumented field the model leaves out)', () => {
		const schema = read('schemas/plan-session.json') as { properties: Record<string, { description?: string; type?: string; minimum?: number; maximum?: number }> };
		expect(schema.properties.rpe).toMatchObject({ type: 'integer', minimum: 1, maximum: 10 });
		expect(schema.properties.rpe?.description).toMatch(/RPE/);
		expect(schema.properties.rpe?.description).toMatch(/whole/i);
	});
});

describe('claim: sessionRpeProblems asks for the rpe field and refuses the day\'s RPE stated in text', () => {
	it('the real live week 2 has no rpe problems on any day (positive control; rules out a check that rejects the correct form)', () => {
		expect(live.flatMap(sessionRpeProblems)).toEqual([]);
	});

	it('a session without rpe is one problem, naming its date (rules out the field being optional to the head coach, or a message the model cannot act on)', () => {
		const problems = sessionRpeProblems(PlanSession.parse(noRpe));
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain('2026-12-07');
	});

	it('the committee Monday, which has rpe 9 but still says "RPE 9 for the day (test)." and "Planned session RPE (whole day): 9 (test)." in text, is a problem for each (rules out checking only the field, or only free text and not the detail)', () => {
		expect(committeeMonday.rpe).toBe(9);
		const problems = sessionRpeProblems(committeeMonday);
		expect(problems).toHaveLength(2);
		expect(problems.some((p) => p.includes('RPE 9 for the day (test).'))).toBe(true);
		expect(problems.some((p) => p.includes('Planned session RPE (whole day): 9 (test).'))).toBe(true);
	});

	it('the day\'s RPE in a block note is a problem too (rules out a text check that skips notes)', () => {
		const noted = withBlock(liveMonday, 'Fran', (b) => ({ ...b, notes: 'RPE 9 for the whole session.' }));
		expect(sessionRpeProblems(noted)).toHaveLength(1);
	});

	it('pacing cues and set-level effort are not the day\'s RPE: "RPE 4 or less, full sentences the whole way" and "build to RPE 8 today" are no problem (rules out refusing every mention of RPE, which the coach\'s voice needs)', () => {
		const cued = withBlock(liveMonday, 'Fran', (b) => ({
			...b,
			prescriptions: [
				...b.prescriptions,
				{ kind: 'freeText', text: 'RPE 4 or less, full sentences the whole way. Talk test beats pace, slower is never wrong, walk breaks are fine.' },
				{ kind: 'freeText', text: 'Week 1 work sets all RPE 6 or less? Build to RPE 8 today; those weights become the baseline.' }
			]
		}));
		expect(sessionRpeProblems(cued)).toEqual([]);
	});
});

describe('claim: the real coach week 2 states a planned RPE for every day, and Monday says it only in the field', () => {
	it('Mon 9, Tue 3, Wed 8, Thu 7, Fri 8, Sat 3 (rules out a missing day, or values copied from the committee week)', () => {
		expect(live.map((s) => [s.date, s.rpe])).toEqual([
			['2026-12-07', 9],
			['2026-12-08', 3],
			['2026-12-09', 8],
			['2026-12-10', 7],
			['2026-12-11', 8],
			['2026-12-12', 3]
		]);
	});

	it('Monday no longer has "RPE 9 for the day (test)." in Fran\'s free text, nor "Planned session RPE (whole day): 9 (test)." in its How (rules out the field added beside the text it replaces)', () => {
		const texts = JSON.stringify(liveMonday);
		expect(texts).not.toContain('RPE 9 for the day');
		expect(texts).not.toContain('Planned session RPE');
		expect(fran(liveMonday).detail?.find((d) => d.label === 'How')?.text).toBe(
			fran(committeeMonday).detail!.find((d) => d.label === 'How')!.text.replace('Planned session RPE (whole day): 9 (test). ', '')
		);
	});
});

describe('claim: set prescriptions the method judges by effort carry rateEffort: true', () => {
	it('percentSets, fixedSets and maxReps accept rateEffort: true (rules out a field on one kind only)', () => {
		const sets = [
			{ kind: 'percentSets', lift: 'shoulder_press', trainingMax: 135, sets: [{ pct: 0.85, reps: 5, amrap: true }], rateEffort: true },
			{ kind: 'fixedSets', movement: 'v_up', sets: 3, reps: 15, rateEffort: true },
			{ kind: 'maxReps', movement: 'pull_up', rateEffort: true }
		];
		for (const p of sets) expect(Prescription.safeParse(p).success, p.kind).toBe(true);
	});

	it('rateEffort: false and rateEffort on an amrap are refused (rules out a boolean that can be written both ways, or effort on timed work, which the whole-day RPE covers)', () => {
		expect(Prescription.safeParse({ kind: 'fixedSets', movement: 'v_up', sets: 3, reps: 15, rateEffort: false }).success).toBe(false);
		expect(Prescription.safeParse({ kind: 'amrap', minutes: 10, movements: [{ movement: 'burpee', reps: 10 }], rateEffort: true }).success).toBe(false);
	});

	it('real week 2: exactly Tue Trunk (v-ups, plank), Thu press main sets, Thu DB bench press and one-arm DB row, and Fri deadlift main sets are marked (rules out marking back-off/FSL sets or every set)', () => {
		const marked = live.flatMap((s) =>
			s.blocks.flatMap((b) =>
				b.prescriptions.flatMap((p, i) => ('rateEffort' in p && p.rateEffort ? [`${s.date} ${b.name} ${i} ${p.kind === 'percentSets' ? p.lift : p.kind === 'fixedSets' ? (p.name ?? p.movement) : p.movement}`] : []))
			)
		);
		expect(marked).toEqual([
			'2026-12-08 Trunk 0 v_up',
			'2026-12-08 Trunk 1 plank',
			'2026-12-10 Shoulder press 0 shoulder_press',
			'2026-12-10 DB bench + row 0 DB bench press',
			'2026-12-10 DB bench + row 1 One-arm DB row',
			'2026-12-11 Deadlift 0 deadlift'
		]);
	});
});

describe('claim: isContingency names the lines for the rare day they apply', () => {
	it.each([
		'If round one of thrusters needs more than 2 breaks, finish at 80 lb and log scaled.',
		'When the bar slows, stop the set.',
		'Short of time or legs heavy: cut these sets first, then back-off sets; main sets last.',
		'Time left: 12 min, 3 sets each; 8 min, 2; under 8, skip and log it.',
		'Pain or calf tightness: stop, walk home, log it.',
		'Pain: stop.',
		'Pain, or calf or hamstring tightness that starts or worsens during the run: stop, walk home, log it.',
		'Poor sleep: cap the main sets at RPE 8.',
		'Missed Monday: do it today.',
		'Dumbbells: every set reached 10 last time? Add a 3 s lowering.'
	])('"%s" is a contingency (rules out one prefix only, case-sensitive matching, or missing the question form)', (text) => {
		expect(isContingency(text)).toBe(true);
	});

	it.each([
		'7.5 mi easy, no faster than 10:04/mi. Never over 10% past your longest run of the last 30 days.',
		'RPE 4 or less, full sentences the whole way. Talk test beats pace, slower is never wrong, walk breaks are fine.',
		'Log every set as clean or not. One missed or ugly rep: the next training max does not rise.',
		'Painless reps only count.',
		'Whenever possible, run outside.',
		'Easy walk · stretch'
	])('"%s" is not (rules out matching a word anywhere, or a prefix without its word boundary)', (text) => {
		expect(isContingency(text)).toBe(false);
	});
});
