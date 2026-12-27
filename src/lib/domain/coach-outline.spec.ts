import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays } from './calendar.ts';
import { outlinedWeeks } from './coach-outline.ts';
import { coachUpdates, updateTitle, type DecisionRecord, type Outline } from './coach-updates.ts';
import { PlanWeek, type PlanSession } from './plan.ts';

// why: the frozen block plan, with the 5k row and the 400 in week 8, the most improved WOD in week 10; every trip and outline is invented. That the screens agree with the tick over whole nights is proven in scripts/coach-outline-screens.spec.ts; these name one state each
const blockStart = '2026-11-30';
const weekNumbers = Array.from({ length: 13 }, (_, i) => i + 1);
const block = new Map(weekNumbers.map((n) => [n, PlanWeek.parse(JSON.parse(readFileSync(`e2e/fixtures/plan/week-${String(n).padStart(2, '0')}.json`, 'utf8')))]));
const dayOf = (n: number, i: number) => addDays(blockStart, (n - 1) * 7 + i);

const away = (week: number, days = 6) => ({ week, cause: Array.from({ length: days }, (_, i) => `${dayOf(week, i)}@outdoor`).join('+') });
let minute = 0;
const line = (today: string, over: Partial<DecisionRecord>): DecisionRecord => ({ at: `${today}T07:${String(minute++ % 60).padStart(2, '0')}:00.000Z`, today, fingerprint: `outline|shape:${today}`, action: 'outline', week: 8, signals: [], model: 'test/judge', costUsd: 0, seconds: 0, outcome: 'applied', ...over });
const outline = (today: string, what: Partial<Outline>) => line(today, { outline: { causes: [], weeks: [], tests: [], ...what } });
const ended = (today: string, causes: Outline['causes'], over: Partial<DecisionRecord> = {}) => line(today, { action: 'outline-ended', ended: causes, ...over });

const row = { id: 'row-5k', from: 8, lostIn: 8, to: 9 };
const first = () => outline('2027-01-02', { causes: [away(8)], weeks: [{ week: 7, intent: 'Seven.' }, { week: 8, intent: 'Eight.' }], tests: [row, { id: 'run-400m', from: 8, lostIn: 8, to: null }] });
const later = () => outline('2027-01-04', { week: 10, causes: [away(10)], weeks: [{ week: 10, intent: 'Ten.' }], tests: [{ id: 'most-improved-wod-3-cardio', from: 10, lostIn: 10, to: 11 }] } as Partial<Outline>);

// why: a week the coach wrote, holding only the tests named
const wrote = (n: number, tests: string[]): PlanSession[] => block.get(n)!.map((s, i) => {
	const { tests: _tests, ...rest } = s;
	return i === 0 && tests.length > 0 ? { ...rest, tests } : rest;
});
const shown = (log: DecisionRecord[], written: Record<number, string[]> = {}) => {
	const weeks = Object.keys(written).map(Number);
	const plan = weekNumbers.flatMap((n) => (weeks.includes(n) ? wrote(n, written[n]!) : block.get(n)!));
	return outlinedWeeks(coachUpdates(log, {}), plan, weeks);
};
const says = (log: DecisionRecord[], written?: Record<number, string[]>) => shown(log, written).map((w) => [w.week, w.intent, w.tests.map((t) => `${t.id} ${t.from}>${t.to}`)]);

describe('Plan shows an outline beside each week it speaks of', () => {
	it('each unwritten week has its intent and the tests that leave it or come to it, a week with a test alone has no intent, and no other week is named (rules out showing a move only where it starts, or a dropped test in no week)', () => {
		expect(says([first()])).toEqual([
			[7, 'Seven.', []],
			[8, 'Eight.', ['row-5k 8>9', 'run-400m 8>null']],
			[9, undefined, ['row-5k 8>9']]
		]);
	});

	it('a written week shows none, while the week its test went to still does (rules out an outline standing beside the sessions that replaced it, or a whole outline dropped with its first written week)', () => {
		expect(says([first()], { 7: [], 8: ['run-400m'] })).toEqual([[9, undefined, ['row-5k 8>9']]]);
		expect(says([first()], { 7: [], 8: [], 9: ['grace', 'row-5k'] })).toEqual([]);
	});

	it('nothing outlined, or an outline that failed, shows nothing', () => {
		expect(says([])).toEqual([]);
		expect(says([line('2027-01-02', { outcome: 'failed', error: 'refused' })])).toEqual([]);
	});

	it('an outline whose trip ended shows neither its intents nor its moves, whether the line that ended it reached main as applied or as failed (rules out reading only applied lines)', () => {
		for (const outcome of ['applied', 'failed'] as const) expect(says([first(), ended('2027-01-05', [away(8)], { outcome })]), outcome).toEqual([]);
	});

	it('a line that ended another trip, or was logged before the outline, ends nothing: a trip cancelled and set again is outlined anew (rules out matching the week alone, or ignoring the order of the log)', () => {
		const all = says([first()]);
		expect(says([first(), ended('2027-01-05', [away(8, 4)])])).toEqual(all);
		expect(says([ended('2027-01-01', [away(8)]), first()])).toEqual(all);
		expect(says([first(), ended('2027-01-02', [away(8)]), { ...first(), today: '2027-01-03' }])).toEqual(all);
	});

	it('of two trips in one outline, one ends: no intent is shown, the ended trip\'s test is home again, and the other trip\'s move still stands (rules out ending every move with any trip, or intents that outlive half their cause)', () => {
		const both = outline('2027-01-02', { causes: [away(8), away(10)], weeks: [{ week: 8, intent: 'Eight.' }, { week: 10, intent: 'Ten.' }], tests: [row, { id: 'most-improved-wod-3-cardio', from: 10, lostIn: 10, to: 11 }] });
		expect(says([both, ended('2027-01-05', [away(10)])])).toEqual([[8, undefined, ['row-5k 8>9']], [9, undefined, ['row-5k 8>9']]]);
	});

	it('a later outline about something else replaces the intents and leaves the older move standing; each week opens the outline it quotes (rules out showing only the newest outline, two intents for one block, or a link to the wrong update)', () => {
		const log = [first(), later()];
		const [newest, oldest] = coachUpdates(log, {});
		expect(says(log)).toEqual([
			[8, undefined, ['row-5k 8>9', 'run-400m 8>null']],
			[9, undefined, ['row-5k 8>9']],
			[10, 'Ten.', ['most-improved-wod-3-cardio 10>11']],
			[11, undefined, ['most-improved-wod-3-cardio 10>11']]
		]);
		expect(shown(log).map((w) => [w.week, w.update])).toEqual([[8, oldest!.id], [9, oldest!.id], [10, newest!.id], [11, newest!.id]]);
	});

	it('once the newest outline ended, the one it replaced does not speak again (rules out falling back to old intents)', () => {
		expect(says([first(), later(), ended('2027-01-05', [away(10)])]).map(([, intent]) => intent)).toEqual([undefined, undefined]);
	});

	it('a test moved on from its new week shows only its last move, on the weeks it leaves and reaches (rules out a week shown to hold a test that has left it)', () => {
		const on = outline('2027-01-04', { causes: [away(9)], tests: [{ ...row, lostIn: 9, to: 11 }] });
		expect(says([first(), on]).flatMap(([week, , tests]) => (tests as string[]).filter((t) => t.startsWith('row-5k')).map((t) => [week, t]))).toEqual([[8, 'row-5k 8>11'], [11, 'row-5k 8>11']]);
	});
});

describe('the sessions of a written week win over a move', () => {
	const on = (to: number) => outline('2027-01-04', { causes: [away(9)], tests: [{ ...row, lostIn: 9, to }] });

	it('week 9 was written with the row and holds it after the outline sent it on to week 10: week 10 does not say it comes (rules out asking only whether the first week it was planned in still holds it)', () => {
		expect(says([first(), on(10)], { 7: [], 8: ['run-400m'], 9: ['row-5k'] })).toEqual([]);
	});

	it('the row was sent back to week 7, which was written without it: week 8 says it goes to week 9 again, as the tick has it (rules out forgetting the move the later one replaced)', () => {
		expect(says([first(), on(7)], { 7: [] }).filter(([week]) => week === 8 || week === 9)).toEqual([[8, undefined, ['row-5k 8>9', 'run-400m 8>null']], [9, undefined, ['row-5k 8>9']]]);
	});

	it('week 7 was written with the row, then the trip that sent it there was cancelled: the row is in week 7, so week 8 says it goes there, and week 9 is silent (rules out hiding every move whose cause ended, or bringing back the older move)', () => {
		expect(says([first(), on(7), ended('2027-01-09', [away(9)])], { 7: ['row-5k'] })).toEqual([[8, undefined, ['row-5k 8>7', 'run-400m 8>null']]]);
	});

	it('the trip was cancelled and week 7 was written without the row, or not yet: no week says the row goes to week 7 (rules out showing an ended move whatever its new week holds)', () => {
		const early = outline('2027-01-02', { causes: [away(8)], tests: [{ ...row, to: 7 }] });
		const log = [early, ended('2027-01-09', [away(8)])];
		expect(says(log)).toEqual([]);
		expect(says(log, { 7: [] })).toEqual([]);
	});
});

describe('a test sent back to its own week has not moved', () => {
	const move = (today: string, lostIn: number, to: number) => outline(today, { causes: [away(lostIn)], tests: [{ ...row, lostIn, to }] });
	const back = [move('2027-01-02', 8, 9), move('2027-01-03', 9, 10), ended('2027-01-04', [away(8)]), move('2027-01-05', 10, 8)];

	it('row 8>9, 9>10, the trip of week 8 cancelled, then 10>8: no week shows a move, before week 8 is written or after (rules out "To week 8" on week 8, or 8>10 coming back because the trip of week 9 still stands)', () => {
		expect(says(back)).toEqual([]);
		expect(says(back, { 7: [] })).toEqual([]);
		expect(says(back, { 7: [], 8: ['row-5k'] })).toEqual([]);
	});

	it('the trip that sent it back is cancelled too: the move to week 10 stands again (rules out a return that wipes older moves for good)', () => {
		const goes = ['row-5k 8>10'];
		expect(says([...back, ended('2027-01-06', [away(10)])])).toEqual([[8, undefined, goes], [10, undefined, goes]]);
	});

	it('week 8 is lost again and the row goes to week 11: weeks 8 and 11 say so (rules out a test that can never move again once home)', () => {
		const goes = ['row-5k 8>11'];
		expect(says([...back, move('2027-01-07', 8, 11)])).toEqual([[8, undefined, goes], [11, undefined, goes]]);
	});

	it('only that test is silent: another moved by the same outline still shows (rules out dropping the whole outline that sent one home)', () => {
		const last = outline('2027-01-05', { causes: [away(10)], tests: [{ ...row, lostIn: 10, to: 8 }, { id: 'most-improved-wod-3-cardio', from: 10, lostIn: 10, to: 11 }] });
		const goes = ['most-improved-wod-3-cardio 10>11'];
		expect(says([...back.slice(0, 3), last])).toEqual([[10, undefined, goes], [11, undefined, goes]]);
	});
});

describe('a test on a day off is not held', () => {
	const whole = [0, 1, 2, 3, 4, 5];
	const off = (week: number, days = whole) => ({ week, cause: days.map((i) => `${dayOf(week, i)}@off_sick`).join('+') });
	const grace = (days = whole) => outline('2027-01-23', { causes: [off(9, days)], tests: [{ id: 'grace', from: 9, lostIn: 9, to: 12 }] });
	const written = { 7: [], 8: [], 9: ['grace'] };

	it('week 9 was written with Grace, then marked sick: week 12 says Grace comes from week 9, also after a later outline about another week (rules out a written week holding a test nobody will do, or days off read from the newest outline alone)', () => {
		const comes = [[12, undefined, ['grace 9>12']]];
		expect(says([grace()], written)).toEqual(comes);
		expect(says([grace(), outline('2027-01-24', { causes: [away(11)] })], written)).toEqual(comes);
	});

	it('only the days after Grace are off, or the days off were cancelled: week 9 holds it and week 12 is silent (rules out one day off emptying its week, or days off that outlive their cause)', () => {
		expect(says([grace([1, 2, 3, 4, 5])], written)).toEqual([]);
		expect(says([grace(), ended('2027-01-24', [off(9)])], written)).toEqual([]);
	});

	it('the row went to week 9, which was written with it, then marked sick, and it moved on to week 11: week 11 says it comes (rules out reading days off only for the week the block plan had the test in)', () => {
		const on = outline('2027-01-23', { causes: [off(9)], tests: [{ ...row, lostIn: 9, to: 11 }] });
		expect(says([first(), on], { 7: [], 8: [], 9: ['row-5k'] })).toEqual([[11, undefined, ['row-5k 8>11']]]);
	});

	it('the row was sent back to week 7, written with it, and week 7 was then marked sick with no week to take the row: week 8 no longer says it goes to week 7 (rules out a new week holding a test on a day off)', () => {
		const early = outline('2027-01-02', { causes: [away(8)], tests: [{ ...row, to: 7 }] });
		expect(says([early], { 7: ['row-5k'] })).toEqual([[8, undefined, ['row-5k 8>7']]]);
		expect(says([early, outline('2027-01-09', { causes: [off(7)] })], { 7: ['row-5k'] })).toEqual([]);
	});
});

describe('how an outline is told', () => {
	const titled = (weeks: number[]) => updateTitle(coachUpdates([outline('2027-01-02', { weeks: weeks.map((week) => ({ week, intent: 'x' })) })], {})[0]!, blockStart);

	it.each([[[7], 'Outlined week 7'], [[6, 7], 'Outlined weeks 6–7'], [[6, 7, 8], 'Outlined weeks 6–8'], [[6, 8], 'Outlined weeks 6 and 8'], [[6, 7, 10], 'Outlined weeks 6, 7 and 10']])('weeks %s: "%s" (rules out a span drawn from the first week to the last over weeks the coach left alone)', (weeks, title) => {
		expect(titled(weeks)).toBe(title);
	});

	it('a failed one is "Couldn\'t outline week 7"', () => {
		expect(updateTitle(coachUpdates([line('2027-01-02', { week: 7, outcome: 'failed', error: 'refused' })], {})[0]!, blockStart)).toBe("Couldn't outline week 7");
	});

	it('it carries what caused it as the record\'s own marks: a trip as away, days off with their reason, a day set home as home (rules out a row with no mark, or every cause drawn as a trip)', () => {
		const cause = `${dayOf(7, 0)}@outdoor+${dayOf(7, 1)}@globo/hotel+${dayOf(7, 2)}@off_other_activity+${dayOf(7, 3)}@home`;
		const [update] = coachUpdates([outline('2027-01-02', { causes: [{ week: 7, cause }], weeks: [{ week: 7, intent: 'x' }] })], {});
		expect(update!.signals).toHaveLength(2);
		expect(update!.signals).toContainEqual({ kind: 'timeOffAhead', days: [{ date: dayOf(7, 2), reason: 'other_activity' }] });
		expect(update!.signals.find((s) => s.kind === 'awayUnplanned')).toMatchObject({ dates: [dayOf(7, 0), dayOf(7, 1), dayOf(7, 3)], places: [expect.anything(), expect.anything(), 'home'] });
	});
});
