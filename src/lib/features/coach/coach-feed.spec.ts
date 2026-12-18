import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { signals, type Signal } from '#lib/domain/coach-decide.ts';
import { coachUpdates, type DecisionRecord, type WeekChange } from '#lib/domain/coach-updates.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import { priorWeeks } from '../../../../scripts/head-coach.ts';
import { recordWindow, type RecordBlock, type RecordDay, type RecordSet } from '../../../../scripts/head-coach/record.ts';
import CoachFeed from './CoachFeed.svelte';
import { signalLines } from './signal-lines.ts';

// why: the e2e build always carries the frozen history, so the feed with no updates (main before the coach's first decision) is proven here, by rendering the component as the server does
const dir = 'e2e/fixtures/coach';
const records = readFileSync(`${dir}/decisions.jsonl`, 'utf8')
	.split('\n')
	.filter((line) => line.trim())
	.map((line) => JSON.parse(line) as DecisionRecord);
const changes: Record<string, WeekChange> = Object.fromEntries(
	readdirSync(`${dir}/changes`).map((name) => {
		const json = JSON.parse(readFileSync(`${dir}/changes/${name}`, 'utf8')) as { before: unknown; after: unknown };
		return [name.replace(/\.json$/, ''), { before: PlanWeek.parse(json.before), after: PlanWeek.parse(json.after) }];
	})
);
const updates = coachUpdates(records, changes);
const html = (props: { updates: typeof updates }) => render(CoachFeed, { props: { ...props, coachWeeks: [2], blockStart: '2026-11-30', today: '2026-12-15' } }).body;
const numberWords = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
const text = (part: string) => part.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ').trim();
// why: the feed's own region: inside main, past the header, without the next-write facts and the disclosure
const outsideDetails = (body: string) => (/<main[^>]*>([\s\S]*?)<\/main>/.exec(body)?.[1] ?? '').replaceAll(/<details[\s\S]*?<\/details>/g, '').replaceAll(/<dl[\s\S]*?<\/dl>/g, '');
const details = (body: string, summary: string) => [...body.matchAll(/<details[\s\S]*?<\/details>/g)].map((m) => m[0]).find((d) => text(d).startsWith(summary)) ?? '';

describe('the Coach feed with no updates', () => {
	const empty = html({ updates: [] });

	it('says in one line what will appear, instead of a blank region (DESIGN-SYSTEM §5 empty state; rules out rendering nothing when the log is empty)', () => {
		const lines = [...outsideDetails(empty).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => text(m[1]!)).filter(Boolean);
		expect(lines).toHaveLength(1);
		expect(lines[0]!.length).toBeGreaterThan(10);
	});

	it('shows no week group', () => {
		expect(empty).not.toMatch(/<h2[^>]*>\s*Week \d+/);
	});

	it('the empty line is gone once there are updates', () => {
		const full = html({ updates });
		const emptyLine = [...outsideDetails(empty).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => text(m[1]!))[0]!;
		expect(text(full)).not.toContain(emptyLine);
	});
});

// why: since #108 the tick hands the coach the athlete's logged record, so the disclosure is tied to the tick's own sources (decide's signal kinds, signalLines' marks, recordWindow, priorWeeks) and cannot drift from them again
describe('What the coach reads', () => {
	const bodies = { 'empty feed': html({ updates: [] }), 'full feed': html({ updates }) };
	// why: the list that follows a heading, up to the next heading or the end of the disclosure
	const listAfter = (part: string, heading: string) => {
		const at = [...part.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].find((m) => text(m[1]!) === heading);
		if (!at) return [];
		const rest = part.slice(at.index + at[0].length).split(/<h3[\s>]/)[0]!;
		return [...rest.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => ({ html: m[1]!, text: text(m[1]!), marks: [...m[1]!.matchAll(/data-mark="([^"]+)"/g)].map((k) => k[1]!), pending: /data-pending/.test(m[1]!) }));
	};

	// why: one signal of each kind; the mapped type makes a new kind in coach-decide.ts a type error here until the disclosure is reconsidered
	const oneOfEach: { [K in Signal['kind']]: Extract<Signal, { kind: K }> } = {
		timeOffAhead: { kind: 'timeOffAhead', days: [{ date: '2026-12-17', reason: 'sick' }] },
		awayUnplanned: { kind: 'awayUnplanned', dates: ['2026-12-17'] },
		missedMainLift: { kind: 'missedMainLift', days: [{ date: '2026-12-15', lifts: ['back_squat'] }] },
		nextWeekUnwritten: { kind: 'nextWeekUnwritten', week: 4 }
	};
	const kinds = Object.keys(oneOfEach) as Signal['kind'][];
	const markOf = (kind: Signal['kind']) => signalLines([oneOfEach[kind]])[0]?.mark;

	for (const [name, body] of Object.entries(bodies)) {
		it(`${name}: is a disclosure with two parts, 'Acts on' then 'Reads when it writes' (rules out one undivided list that blurs what triggers the coach with what it reads)`, () => {
			const part = details(body, 'What the coach reads');
			expect(text(part)).toMatch(/^What the coach reads/);
			const headings = [...part.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map((m) => text(m[1]!));
			expect(headings).toEqual(['Acts on', 'Reads when it writes']);
		});
	}

	it("'Acts on' has one row per signal kind decide() raises, no more and no fewer (rules out listing something the tick never acts on, such as loads or scores, or dropping a trigger)", () => {
		expect(listAfter(details(bodies['full feed'], 'What the coach reads'), 'Acts on')).toHaveLength(kinds.length);
	});

	it("'Acts on' draws each signal with the same mark the feed draws it with (signalLines), and the away mark broken as pending (rules out a disclosure whose marks differ from the update rows', DESIGN-SYSTEM §2 vocabulary)", () => {
		const rows = listAfter(details(bodies['full feed'], 'What the coach reads'), 'Acts on');
		const drawn = rows.flatMap((r) => r.marks).toSorted();
		const expected = kinds.map(markOf).filter((m): m is NonNullable<typeof m> => m !== undefined).toSorted();
		expect(drawn).toEqual(expected);
		for (const row of rows) expect(row.marks.length, row.text).toBeLessThanOrEqual(1);
		const away = rows.find((r) => r.marks.includes('away'));
		expect(away?.pending, 'away is drawn broken: a stay the plan does not fit yet').toBe(true);
	});

	it("'Acts on' says in words what each signal is: time off set ahead, days away the plan does not fit yet, main-lift days this week not logged (rules out a vaguer trigger such as any missed day, or past time off)", () => {
		const rows = listAfter(details(bodies['full feed'], 'What the coach reads'), 'Acts on');
		const row = (mark: string) => rows.find((r) => r.marks.includes(mark))?.text.toLowerCase() ?? '';
		expect(row('off')).toContain('time off');
		expect(row('off')).toContain('ahead');
		expect(row('away')).toContain('away');
		expect(row('away')).toMatch(/not fit|doesn't fit/);
		expect(row('open')).toContain('main-lift');
		expect(row('open')).toContain('this week');
		expect(row('open')).toContain('not logged');
	});

	it("'Acts on' has one unmarked row, for the weekly write: from Friday, next week if it is not written, as decide() raises it Friday but not Thursday (rules out a weekly write said to happen on another day)", () => {
		const unmarked = listAfter(details(bodies['full feed'], 'What the coach reads'), 'Acts on').filter((r) => r.marks.length === 0);
		expect(markOf('nextWeekUnwritten')).toBeUndefined();
		expect(unmarked).toHaveLength(1);
		expect(unmarked[0]!.text).toMatch(/Friday/);
		expect(unmarked[0]!.text.toLowerCase()).toContain('next week');
		expect(unmarked[0]!.text.toLowerCase()).toMatch(/not written|unwritten/);
		const raised = (today: string) => signals({ today, blockStart: '2026-11-30', plan: [], coachWeeks: [], records: [], calendar: {}, handled: [] }).map((s) => s.kind);
		expect(raised('2026-12-17')).not.toContain('nextWeekUnwritten');
		expect(raised('2026-12-18')).toContain('nextWeekUnwritten');
	});

	it("'Reads when it writes' says it reads what the athlete logged over as many weeks as recordWindow spans before the written week, naming sets, loads, reps, effort, scores, runs and notes (rules out a window that drifts from record.ts, or a list that leaves out a field the coach is sent)", () => {
		const rows = listAfter(details(bodies['full feed'], 'What the coach reads'), 'Reads when it writes');
		const logged = rows.find((r) => /logged/.test(r.text))?.text ?? '';
		const monday = '2027-01-04';
		const window = recordWindow(monday, 6, '2026-11-30');
		const weeksBefore = (Date.parse(monday) - Date.parse(window.from)) / (7 * 86_400_000);
		expect(window.to).toBe('2027-01-10');
		expect(logged).toContain(`last ${numberWords[weeksBefore]} weeks`);
		// why: keyed by the record's own field names, so renaming or dropping one is a type error here
		const words: Partial<Record<keyof RecordSet | keyof RecordBlock | keyof RecordDay, string>> = { loggedSets: 'sets', load: 'loads', reps: 'reps', rpe: 'effort', score: 'scores', run: 'runs', notes: 'notes' };
		for (const word of Object.values(words)) expect(logged, word).toMatch(new RegExp(`\\b${word}\\b`));
	});

	it("'Reads when it writes' says it reads the block plan and as many weeks it wrote as priorWeeks keeps (rules out a count that drifts from head-coach.ts)", () => {
		const rows = listAfter(details(bodies['full feed'], 'What the coach reads'), 'Reads when it writes');
		const wrote = rows.find((r) => /wrote/.test(r.text))?.text ?? '';
		// why: a directory with no coach weeks falls back to plan/, which holds all 13, so only keep limits the count
		const keep = priorWeeks(path.join(tmpdir(), 'no-coach-weeks-here'), 10).length;
		expect(keep).toBe(priorWeeks(path.join(tmpdir(), 'no-coach-weeks-here'), 13).length);
		expect(wrote).toContain('block plan');
		expect(wrote).toContain(`last ${numberWords[keep]} weeks it wrote`);
	});

	for (const [name, body] of Object.entries(bodies)) {
		it(`${name}: no line says the coach does not read loads, reps, scores or effort, which has been false since #108 (rules out the stale disclaimer surviving anywhere in the disclosure)`, () => {
			const part = details(body, 'What the coach reads');
			// why: each rendered line, then each sentence in it; the disclosure as a whole has no full stops, so one sentence split over all of it joins unrelated lines
			const lines = [...part.matchAll(/<(li|p|h3|summary|span)[^>]*>([\s\S]*?)<\/\1>/g)].flatMap((m) => text(m[2]!).split(/(?<=[.;])\s/));
			expect(lines.length).toBeGreaterThan(0);
			for (const line of lines) {
				if (!/\b(not|never|no)\b|n't/i.test(line)) continue;
				for (const word of ['load', 'rep', 'score', 'effort', 'rpe']) expect(line.toLowerCase(), `${word} in a negated line`).not.toContain(word);
			}
		});
	}
});

describe('the feed groups updates by week, newest first', () => {
	it('Week 2 (the 12-08 rewrite) comes before Week 1 (the stopped weekly write, then the open failure)', () => {
		const body = text(html({ updates }));
		const at = (s: string) => body.indexOf(s);
		expect(at('Week 2')).toBeGreaterThan(-1);
		expect(at('Rewrote Tue–Sat')).toBeGreaterThan(at('Week 2'));
		expect(at('Week 1')).toBeGreaterThan(at('Rewrote Tue–Sat'));
		expect(at("Couldn't write week 2")).toBeGreaterThan(at('Week 1'));
		expect(at("Couldn't rewrite Thu")).toBeGreaterThan(at("Couldn't write week 2"));
	});
});
