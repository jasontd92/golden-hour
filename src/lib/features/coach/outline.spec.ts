import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { testBattery, testName } from '#lib/domain/battery.ts';
import { coachUpdates, type DecisionRecord, type Outline } from '#lib/domain/coach-updates.ts';
import CoachFeed from './CoachFeed.svelte';
import CoachUpdate from './CoachUpdate.svelte';
import WeekOutline from './WeekOutline.svelte';

const blockStart = '2026-11-30';
const line = (today: string, over: Partial<DecisionRecord>): DecisionRecord => ({ at: `${today}T07:00:00.000Z`, today, fingerprint: `outline|shape:${today}`, action: 'outline', week: 7, signals: [], model: 'test/judge', costUsd: 0, seconds: 0, outcome: 'applied', ...over });
const trip = { week: 7, cause: '2027-01-11@outdoor+2027-01-12@outdoor' };
const daysOff = { week: 10, cause: '2027-02-01@off_sick+2027-02-02@off_sick' };
const both: Outline = {
	causes: [trip, daysOff],
	weeks: [{ week: 7, intent: 'Run outside and rest from lifting.' }, { week: 8, intent: 'Start the anchor.' }],
	tests: [{ id: 'row-5k', from: 8, lostIn: 7, to: 10 }, { id: 'run-400m', from: 8, lostIn: 7, to: null }]
};
const sentBack: Outline['tests'] = [{ id: 'row-5k', from: 8, lostIn: 10, to: 8 }, { id: 'run-400m', from: 8, lostIn: 10, to: 7 }];
const outlined = line('2027-01-03', { outline: both });
const text = (html: string) => html.replaceAll(/<!--[\s\S]*?-->/g, '').replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ').trim();
const rows = (log: DecisionRecord[], today = '2027-01-05') => {
	const body = render(CoachFeed, { props: { updates: coachUpdates(log, {}), coachWeeks: [2, 4, 5, 6], blockStart, today } }).body;
	return [...body.matchAll(/<a [\s\S]*?<\/a>/g)].map((m) => ({ html: m[0], text: text(m[0]) }));
};
const page = (log: DecisionRecord[], index = 0, today = '2027-01-05') => render(CoachUpdate, { props: { update: coachUpdates(log, {})[index]!, blockStart, today } }).body;
const section = (html: string, name: string) => [...html.matchAll(/<section[\s\S]*?<\/section>/g)].map((m) => m[0]).find((s) => text(s).startsWith(name)) ?? '';

describe('an outline in the Coach feed', () => {
	it('is one row: its weeks, its day, each test it moved or dropped by name, and the marks of the trip and the days off (rules out a row of ids, a dropped test left out, or a row with no cause)', () => {
		const [row, ...rest] = rows([outlined]);
		expect(rest).toEqual([]);
		expect(row!.text).toContain('Outlined weeks 7–8');
		expect(row!.text).toContain('Sun Jan 3 · 5k row to week 10 · 400 m run dropped');
		expect([...row!.html.matchAll(/data-mark="(\w+)"/g)].map((m) => m[1]).toSorted()).toEqual(['away', 'off']);
	});

	it('one that moved no test ends at its date (rules out a dangling middle dot)', () => {
		expect(rows([line('2027-01-03', { outline: { ...both, tests: [] } })])[0]!.text).toMatch(/Sun Jan 3$/);
	});

	it('a test sent back to its own week reads "back to week 8", beside a move to an earlier week that reads as before (rules out "to week 8" for a test that came home, or "back" on every move to an earlier week)', () => {
		expect(rows([line('2027-01-03', { outline: { ...both, tests: sentBack } })])[0]!.text).toMatch(/· 5k row back to week 8 · 400 m run to week 7$/);
	});

	it('reads "Replaced" once a later outline applies, not when a later one fails (rules out a failed try that takes over)', () => {
		const next = line('2027-01-04', { week: 10, outline: { ...both, causes: [daysOff], tests: [] } });
		expect(rows([outlined, next]).map((r) => /Replaced|Ended/.exec(r.text)?.[0])).toEqual([undefined, 'Replaced']);
		expect(rows([outlined, line('2027-01-04', { week: 10, outcome: 'failed', error: 'refused' })]).map((r) => r.text).join()).not.toContain('Replaced');
	});

	it('reads "Ended" with the day the coach saw it, applied or refused, and the ended line is no row of its own (rules out the outline\'s own day, or an extra untitled row)', () => {
		for (const outcome of ['applied', 'failed'] as const) {
			const seen = rows([outlined, line('2027-01-05', { action: 'outline-ended', outcome, ended: [trip] })], '2027-01-06');
			expect(seen).toHaveLength(1);
			expect(seen[0]!.text).toContain('Ended Tue Jan 5');
		}
	});

	it('every test of the battery has a name of its own, never its id (rules out "crossfit-total to week 12")', () => {
		const names = testBattery.map((id) => testName(id));
		expect(names.filter((name) => /[a-z]-[a-z\d]+-|^[a-z-]+$/.test(name))).toEqual([]);
		expect(new Set(names).size).toBe(testBattery.length);
	});
});

describe("an outline's page", () => {
	const html = page([outlined]);

	it('names what caused it, each with its own week (rules out two weeks\' days run together)', () => {
		const record = text(section(html, 'From your record'));
		expect(record).toMatch(/Mon, Tue Away · Week 7/);
		expect(record).toMatch(/Mon, Tue Sick · Week 10/);
	});

	it('gives the intent of each week, each a link to that week on Plan, and no "Open week" button (rules out one link to the first week, or two ways to the same place)', () => {
		const links = [...html.matchAll(/<a [^>]*href="([^"]*)"[\s\S]*?<\/a>/g)].map((m) => [m[1], text(m[0])]);
		expect(links).toEqual([[expect.stringMatching(/\/week\?w=7$/), 'Week 7 Run outside and rest from lifting.'], [expect.stringMatching(/\/week\?w=8$/), 'Week 8 Start the anchor.']]);
		expect(text(html)).not.toContain('Open week');
	});

	it('gives each test its old and new week, or says it was dropped and from where (rules out the new week alone)', () => {
		const tests = text(section(html, 'Tests'));
		expect(tests).toMatch(/5k row Week 8 → 10/);
		expect(tests).toMatch(/400 m run Dropped from week 8/);
	});

	it('a test sent back to its own week reads "Back to week 8", beside a move with both its weeks (rules out "Week 8 → 8")', () => {
		expect(text(section(page([line('2027-01-03', { outline: { ...both, tests: sentBack } })]), 'Tests'))).toBe('Tests 5k row Back to week 8 400 m run Week 8 → 7');
	});

	it('says when it was replaced or ended (rules out a page that presents an old decision as the plan)', () => {
		const next = line('2027-01-04', { week: 10, outline: { ...both, causes: [daysOff], tests: [] } });
		expect(text(page([outlined, next], 1))).toContain('Replaced');
		expect(text(page([outlined, line('2027-01-05', { action: 'outline-ended', ended: [trip] })]))).toContain('Ended Tue Jan 5');
	});

	it('one that moved no test has no Tests heading, and a week\'s own update keeps its "Open week" button (rules out an empty section, or the button lost everywhere)', () => {
		expect(section(page([line('2027-01-03', { outline: { ...both, tests: [] } })]), 'Tests')).toBe('');
		expect(text(page([line('2027-01-01', { action: 'rewrite-week', week: 6 })]))).toContain('Open week 6');
	});
});

describe('a week with no day for a test', () => {
	const wrote = (testsLeftOut?: string[]) => line('2027-01-01', { action: 'rewrite-week', week: 8, fingerprint: 'rewrite-week|w8|next:8', ...(testsLeftOut ? { testsLeftOut } : {}) });

	it('counts them in its caption and names them on its page (rules out a benchmark lost with no word, or ids on the page)', () => {
		expect(rows([wrote(['row-5k'])])[0]!.text).toMatch(/· 1 test left out$/);
		expect(rows([wrote(['row-5k', 'run-400m'])])[0]!.text).toMatch(/· 2 tests left out$/);
		expect(text(section(page([wrote(['row-5k', 'run-400m'])]), 'Tests left out'))).toBe('Tests left out 5k row 400 m run');
	});

	it('a week that held them all says nothing (rules out "0 tests left out")', () => {
		expect(rows([wrote()])[0]!.text).not.toContain('left out');
		expect(text(page([wrote()]))).not.toContain('left out');
	});
});

describe('a failure in the feed', () => {
	const failed = line('2026-12-29', { action: 'rewrite-days', week: 5, from: '2026-12-30', fingerprint: 'rewrite-days|w5|off:2026-12-30=sick', outcome: 'failed' });
	const next = line('2027-01-01', { action: 'rewrite-week', week: 6, fingerprint: 'rewrite-week|w6|next:6' });
	const has = (log: DecisionRecord[], today: string) => rows(log, today).some((r) => r.text.includes("Couldn't rewrite Wed–Sat"));

	it('with week 6 written after it, a failed change to week 5 is still there to its Sunday and gone on Monday (rules out hiding it the night the next week is written, or leaving it for good)', () => {
		expect(['2027-01-01', '2027-01-03', '2027-01-04', '2027-02-01'].map((today) => has([failed, next], today))).toEqual([true, true, false, false]);
	});

	it('that nothing followed, or only an outline did, stays (rules out dropping every failure with its week, or an outline that counts as a week written)', () => {
		expect(has([failed], '2027-02-01')).toBe(true);
		expect(has([failed, outlined], '2027-02-01')).toBe(true);
	});
});

describe("the coach's outline of a week on Plan", () => {
	const shown = (outline: Parameters<typeof WeekOutline>[1]['outline']) => render(WeekOutline, { props: { outline } }).body;
	const tests = [{ id: 'row-5k', from: 8, to: 10 }, { id: 'run-400m', from: 8, to: null }];

	it('says the intent, which opens the update, then each test as it looks from that week (rules out "To week 10" on week 10 itself)', () => {
		const eight = shown({ week: 8, update: 'the-update', intent: 'Start the anchor.', tests });
		expect(text(eight)).toBe("Coach's outline Start the anchor. 5k row To week 10 400 m run Dropped");
		expect([...eight.matchAll(/<a [^>]*href="([^"]*)"[\s\S]*?<\/a>/g)].map((m) => [m[1], text(m[0])])).toEqual([[expect.stringMatching(/\/coach\/the-update$/), 'Start the anchor.']]);
		expect(text(shown({ week: 10, update: 'the-update', tests: [tests[0]!] }))).toBe("Coach's outline 5k row From week 8");
	});
});
