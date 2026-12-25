import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { holdProblems, PlanWeek, restProblems, type Block, type PlanSession } from '#lib/domain/plan.ts';
import { blockLines } from '#lib/features/today/prescription-lines.ts';
import { withTimedHolds } from './fixtures/timed-holds.ts';
import { readCalendar, validationProblems } from './head-coach.ts';
import { withSessionRpe } from './plan-app-text.ts';
import { blockFrom, blockText } from './plan-fixes.ts';
import { readInputs, renderPlan } from './plan-generate.ts';

const readWeek = (file: string) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
// why: a frozen coach week and calendar as of 2026-12-16; the live calendar changes with the athlete's trips, so a live week may rightly not fit it until the coach rewrites
const frozen = 'scripts/fixtures/served-2026-12-16';
// why: re-prescribed for timed holds: that week's plank and L-sit are written as holdSets, so its rpe is all that is judged here
const live = withTimedHolds(readWeek(`${frozen}/head-coach/weeks/week-02.json`));
const generated = Object.entries(renderPlan(readInputs()))
	.filter(([name]) => /^week-\d+\.json$/.test(name))
	.flatMap(([, json]) => PlanWeek.parse(JSON.parse(json)));
const byId = (id: string) => generated.find((s) => s.id === id)!;
const freeTexts = (s: PlanSession) => s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : [])));
const withoutRpe = ({ rpe: _rpe, ...s }: PlanSession): PlanSession => s;

describe('claim: the generator reads the committee\'s "RPE N for the day" into rpe (scripts/plan-app-text.ts withSessionRpe)', () => {
	it('18 of the 73 generated sessions carry rpe (rules out reading no text, or reading every "RPE N" cue)', () => {
		expect(generated).toHaveLength(73);
		expect(generated.filter((s) => s.rpe !== undefined)).toHaveLength(18);
	});

	it('every generated rpe is the N of its own "RPE N for the day" line, and every session with such a line has it (rules out a fixed value, or the first RPE number in the session)', () => {
		const stated = (s: PlanSession) => freeTexts(s).map((t) => /\bRPE (\d+)(?:\.\d)? for the day\b/i.exec(t)?.[1]).find((n) => n !== undefined);
		for (const s of generated) expect(s.rpe, s.id).toBe(stated(s) === undefined ? undefined : Number(stated(s)));
	});

	it('real cases: week 2 Monday "RPE 9 for the day (test)." is 9; week 13 Saturday "RPE 9 for the day, 400 and Grace (test)." is 9; week 7 Saturday\'s "RPE 4 or less, full sentences" sets nothing (rules out a pacing cue read as the day\'s RPE)', () => {
		expect(freeTexts(byId('evo5-w02-mon'))).toContain('RPE 9 for the day (test).');
		expect(byId('evo5-w02-mon').rpe).toBe(9);
		expect(freeTexts(byId('evo5-w13-sat'))).toContain('RPE 9 for the day, 400 and Grace (test).');
		expect(byId('evo5-w13-sat').rpe).toBe(9);
		expect(freeTexts(byId('evo5-w07-sat')).some((t) => t.startsWith('RPE 4 or less'))).toBe(true);
		expect(byId('evo5-w07-sat').rpe).toBeUndefined();
	});

	it('a session with no "for the day" line is returned without an rpe key, not rpe: undefined (rules out a key that changes the committed JSON)', () => {
		const easy = withSessionRpe(withoutRpe(byId('evo5-w07-sat')));
		expect('rpe' in easy).toBe(false);
	});

	it('the committed plan/ weeks are the generator\'s output, rpe included (rules out a hand-edited or stale plan)', () => {
		const rendered = renderPlan(readInputs());
		for (const [name, json] of Object.entries(rendered)) if (/^week-\d+\.json$/.test(name)) expect(readFileSync(`plan/${name}`, 'utf8'), name).toBe(json);
	});
});

describe('claim: head-coach validationProblems includes sessionRpeProblems, so the model is asked again', () => {
	const calendar = readCalendar(`${frozen}/head-coach/locations.json`);

	it('the frozen coach week 2 passes validation against its frozen calendar (positive control; rules out a check that rejects a week the coach really wrote)', () => {
		expect(validationProblems(live, calendar)).toEqual([]);
	});

	it('the frozen week with Wednesday\'s rpe removed fails, naming 2026-12-09 (rules out validation leaving the rpe check out)', () => {
		const week = live.map((s) => (s.date === '2026-12-09' ? withoutRpe(s) : s));
		const problems = validationProblems(week, calendar);
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain('2026-12-09');
	});

	it('the frozen week with "RPE 8 for the day." put back in Wednesday\'s text fails (rules out validation checking only the field)', () => {
		const week = live.map((s) =>
			s.date === '2026-12-09' ? { ...s, blocks: s.blocks.map((b, i) => (i === 0 ? { ...b, prescriptions: [...b.prescriptions, { kind: 'freeText' as const, text: 'RPE 8 for the day.' }] } : b)) } : s
		);
		expect(validationProblems(week, calendar).join('\n')).toContain('RPE 8 for the day.');
	});

	it('the v1 sample (no rpe anywhere) has one rpe problem per session beside its rest and hold problems (rules out rpe problems replacing the others)', () => {
		const v1 = readWeek('team/head-coach/samples/week-02-travel-v1.json');
		const problems = validationProblems(v1, readCalendar('team/head-coach/samples/locations-travel-v1.json'));
		const rest = v1.flatMap(restProblems);
		const others = [...rest, ...v1.flatMap(holdProblems)];
		expect(problems).toEqual(expect.arrayContaining(others));
		const rpe = problems.filter((p) => !others.includes(p));
		expect(rpe).toHaveLength(v1.length);
		for (const s of v1) expect(rpe.some((p) => p.includes(s.date)), s.date).toBe(true);
	});
});

describe('claim: signed text keeps every contingency line where the coach put it (scripts/plan-fixes.ts uses blockLines inline)', () => {
	const longRun = byId('evo5-w07-sat').blocks.find((b) => b.name === 'Long run')!;
	const accessory = byId('evo5-w02-tue').blocks.find((b) => b.name === 'Accessory')!;

	it('the week 7 long run\'s "Pain or calf tightness: stop, walk home, log it." is a line of its signed text, though Today moves it off the face (rules out signed text built from the Today lines)', () => {
		expect(blockText(longRun)).toMatch(/^(FACE|WORK) Pain or calf tightness: stop, walk home, log it\.$/m);
		expect(blockLines(longRun).map((l) => l.text)).not.toContain('Pain or calf tightness: stop, walk home, log it.');
	});

	it('week 2 Tuesday Accessory ("Short of time...", "Time left...", a question) rebuilds from its own signed text unchanged (rules out a round trip that loses or moves contingency lines and fails plan generation)', () => {
		const text = blockText(accessory);
		for (const start of ['Short of time or legs heavy', 'Time left: 12 min', 'Week 1 work sets all RPE 6 or less?']) expect(text).toContain(start);
		const rebuilt: Block = blockFrom(accessory, text, 'evo5-w02-tue Accessory');
		expect(blockText(rebuilt)).toBe(text);
		expect(rebuilt.prescriptions).toEqual(accessory.prescriptions);
	});
});
