import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { addDays } from '#lib/domain/calendar.ts';
import { decide, type Decision } from '#lib/domain/coach-decide.ts';
import type { DecisionRecord } from '#lib/domain/coach-updates.ts';
import type { LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { servePlan } from '#lib/domain/serve-plan.ts';

// why: the proof that whatever the tick asks for has a valid answer. decide, act, the message, coach()'s validators and the merge are the real ones; only the model is a stand-in. It knows nothing but the message it is sent, so a demand the message makes impossible, or a day off it leaves out, shows here as a refused or wrong answer
interface Sent {
	options: Map<string, string[]>;
	lifts: string[];
	note: string;
	dates: string[];
}
const judge = vi.hoisted(() => ({ sent: [] as unknown[] }));
vi.mock('./head-coach/gateway.ts', () => ({
	viaGateway: () => true,
	runGateway: async (message: string) => {
		const part = (tag: string) => message.split(`<${tag}>\n`)[1]?.split(`\n</${tag}>`)[0] ?? '';
		const week = Number(/write week (\d+)/i.exec(message)![1]);
		const from = /Return only the sessions from (\S+) onward/.exec(message)?.[1] ?? '';
		const options = new Map([...part('where').matchAll(/^(\d{4}-\d\d-\d\d) \(\w+\): (.+)$/gm)].map((m) => [m[1]!, m[2]!.split(' or ')]));
		const note = part('change');
		const off = new Set(/Time off: .*/.exec(note)?.[0].match(/\d{4}-\d\d-\d\d/g) ?? []);
		for (const line of part('athlete_record').split('\n').filter((l) => l.startsWith('{'))) {
			const day = JSON.parse(line) as { date: string; state: string };
			if (day.state === 'off') off.add(day.date);
		}
		const lifts = /as percentSets: ([^.]+)\./.exec(part('keep_lifts'))?.[1]!.split(', ') ?? [];
		const tests = [...part('tests').matchAll(/: tests (\[[^\]]*\])/g)].flatMap((m) => JSON.parse(m[1]!) as string[]);
		const barbell = ['home', 'rec', 'globo'];
		const easy = { name: 'Easy run', kind: 'conditioning', minutes: 20, hard: false, prescriptions: [{ kind: 'steady', movement: 'run', minutes: 20 }] };
		const heavy = (lift: string) => ({ name: 'Main lift', kind: 'strength', minutes: 15, hard: true, restSeconds: 180, prescriptions: [{ kind: 'percentSets', lift, trainingMax: 100, sets: [{ pct: 0.65, reps: 5, amrap: false }] }] });
		const sessions = [...options]
			.filter(([date]) => date >= from && !off.has(date))
			.map(([date, places], i) => {
				const location = places.find((p) => barbell.includes(p)) ?? places[0]!;
				return { date, week, title: 'Answer', why: 'Keeps the week going.', rpe: 6, location, ...(i === 0 && tests.length > 0 ? { tests } : {}), blocks: [easy, ...(barbell.includes(location) ? lifts.map(heavy) : [])] };
			});
		judge.sent.push({ options, lifts, note, dates: sessions.map((s) => s.date) } satisfies Sent);
		return { output: { sessions }, costUsd: 0, seconds: 0 };
	}
}));
const { act, handledFingerprints, readLivePlan } = await import('./coach-tick.ts');

// why: the frozen block plan; every trip and day off is invented
const repo = process.cwd();
const blockStart = '2026-11-30';
const weekNumbers = Array.from({ length: 13 }, (_, i) => i + 1);
const file = (n: number) => `week-${String(n).padStart(2, '0')}.json`;
const block = new Map(weekNumbers.map((n) => [n, PlanWeek.parse(JSON.parse(readFileSync(`e2e/fixtures/plan/${file(n)}`, 'utf8')))]));
const mondayOf = (n: number) => addDays(blockStart, (n - 1) * 7);
const liftsOn = (s: PlanSession) => s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p.lift as string] : [])));

let serial = 0;
const stamp = () => ({ id: `01a2a000-0000-7000-8000-${String(++serial).padStart(12, '0')}`, loggedAt: '2026-12-01T00:00:00.000Z', deviceId: 'fixture', revision: 1 });
const saved = (date: string) => ({ kind: 'session', sessionDate: date, ...stamp() }) as AnyRecord;
const off = (date: string) => ({ kind: 'timeOff', from: date, to: date, reason: 'unavailable', ...stamp() }) as AnyRecord;

// why: what a day still ahead can be. dropped: off, and an earlier rewrite already took its session away; empty: a rest day at home; back: planned for a trip that was then cancelled
type Day = 'home' | 'hotel' | 'globo' | 'off' | 'dropped' | 'empty' | 'back';
const isOff = (day: Day) => day === 'off' || day === 'dropped';
interface Case {
	n: number;
	today: string;
	// why: one for each day of week n from today to Saturday
	days: Day[];
	past: 'saved' | 'off';
	written: boolean;
}
const label = (c: Case) => `week ${c.n}${c.written ? '' : ' unwritten'} on ${c.today}, past ${c.past}: ${c.days.join(' ')}`;

interface Asked {
	c: Case;
	decision: Decision;
	record: DecisionRecord;
	sent: Sent;
	tries: number;
	// why: worked out here from the case, not read from the code under test
	open: string[];
	barbellLeft: boolean;
	lifts: string[];
}
async function ask(c: Case): Promise<Asked | undefined> {
	const dates = [0, 1, 2, 3, 4, 5].map((i) => addDays(mondayOf(c.n), i));
	const ahead = new Map(dates.filter((date) => date >= c.today).map((date, i) => [date, c.days[i]!]));
	const week = block
		.get(c.n)!
		.filter((s) => !['dropped', 'empty'].includes(ahead.get(s.date) ?? ''))
		.map((s): PlanSession => (ahead.get(s.date) === 'back' ? { ...s, location: 'hotel' } : s));
	const calendar: LocationCalendar = Object.fromEntries([...ahead].flatMap(([date, day]) => (day === 'hotel' || day === 'globo' ? [[date, day]] : [])));
	const before = block.get(c.n - 1) ?? [];
	const behind = week.filter((s) => s.date < c.today);
	const records = [...before.map((s) => saved(s.date)), ...behind.map((s) => (c.past === 'saved' ? saved(s.date) : off(s.date))), ...[...ahead].flatMap(([date, day]) => (isOff(day) ? [off(date)] : []))];
	const plan = [...before, ...week];
	const decision = decide({ today: c.today, blockStart, plan, coachWeeks: c.written ? weekNumbers : [], records, calendar, handled: [] }).find((d) => d.week === c.n);
	if (!decision) return undefined;
	for (const dir of ['plan', 'head-coach']) rmSync(dir, { recursive: true, force: true });
	for (const dir of ['plan', 'head-coach/weeks']) mkdirSync(dir, { recursive: true });
	writeFileSync(`plan/${file(c.n)}`, JSON.stringify(block.get(c.n)));
	if (c.written) writeFileSync(`head-coach/weeks/${file(c.n)}`, JSON.stringify(week));
	writeFileSync('head-coach/locations.json', JSON.stringify(calendar));
	judge.sent = [];
	const record = await act(decision, c.today, 'test/judge', undefined, { plan, records });
	const from = decision.action === 'rewrite-days' ? decision.from : mondayOf(c.n);
	const open = [...ahead].filter(([date, day]) => date >= from && !isOff(day)).map(([date]) => date);
	const lifts = new Set([...week.filter((s) => s.date >= from), ...(c.past === 'off' ? behind : [])].flatMap(liftsOn));
	return { c, decision, record, sent: judge.sent[0] as Sent, tries: judge.sent.length, open, barbellLeft: open.some((date) => ahead.get(date) !== 'hotel'), lifts: [...lifts].toSorted() };
}

type Span = readonly [number, number] | undefined;
const spans = (length: number): Span[] => [undefined, ...Array.from({ length }, (_, i) => Array.from({ length: length - i }, (__, j) => [i, i + j] as const)).flat()];
const mixes = (length: number, trips: Span[]): Day[][] => {
	const within = (span: Span, i: number) => span !== undefined && i >= span[0] && i <= span[1];
	const all = trips.flatMap((trip) => spans(length).map((free) => Array.from({ length }, (_, i): Day => (within(free, i) ? 'off' : within(trip, i) ? 'hotel' : 'home'))));
	return [...new Map(all.map((days) => [days.join(), days])).values()];
};
const anyDays = (states: readonly Day[], length: number): Day[][] => (length === 0 ? [[]] : anyDays(states, length - 1).flatMap((days) => states.map((s) => [...days, s])));

// why: weeks 2 to 11 have their main lifts on the same weekdays. So every week is asked about as a whole, on the Sunday before if written and the Friday before if not, with every stretch of days off and any stay that lasts to Saturday (or none, or all week); and the weeks of each shape (1, 3, 12, 13) on each of their days, with every stay
const everyWeek = function* (): Generator<Case> {
	for (const n of [1, 3, 12, 13]) for (let i = 0; i < 6; i++) for (const days of mixes(6 - i, spans(6 - i))) yield { n, today: addDays(mondayOf(n), i), days, past: 'off', written: true };
	for (const n of weekNumbers.slice(1)) {
		for (const days of mixes(6, spans(6).filter((s) => !s || s[1] === 5))) yield { n, today: addDays(mondayOf(n), -1), days, past: 'saved', written: true };
		for (const days of mixes(6, [undefined, [0, 5]])) yield { n, today: addDays(mondayOf(n), -3), days, past: 'saved', written: false };
	}
};
// why: the shapes a next week can have (full, retest, last), asked about the Sunday before with every mix of days at home, away and planned for a trip since cancelled
const nextWeekTrips = function* (): Generator<Case> {
	for (const n of [3, 12, 13]) for (const days of anyDays(['home', 'hotel', 'back'], 6)) yield { n, today: addDays(mondayOf(n), -1), days, past: 'saved', written: true };
};
// why: week 3 has a main lift on Friday, so from Thursday on every mix of days decides whether it can be kept
const everyMix = function* (): Generator<Case> {
	for (const i of [3, 4, 5]) for (const days of anyDays(['home', 'hotel', 'globo', 'off', 'dropped', 'empty', 'back'], 6 - i)) yield { n: 3, today: addDays(mondayOf(3), i), days, past: 'off', written: true };
};

const asked: Asked[] = [];
const unasked: Case[] = [];
let scratch: string;
beforeAll(async () => {
	scratch = mkdtempSync(path.join(tmpdir(), 'coach-tick-answerable-'));
	for (const dir of ['prompts', 'schemas', 'team/head-coach', 'profiles']) mkdirSync(path.join(scratch, dir), { recursive: true });
	for (const name of ['team/athlete', 'team/head-coach/current', 'prompts/head-coach', ...['wendler', 'nick-bare', 'glassman-crossfit', 'seiler', 'first-running-frequency', 'hinshaw'].map((c) => `profiles/${c}`)]) writeFileSync(path.join(scratch, `${name}.md`), 'fixture');
	writeFileSync(path.join(scratch, 'schemas/plan-week.json'), readFileSync('schemas/plan-week.json'));
	process.chdir(scratch);
	for (const cases of [everyWeek(), nextWeekTrips(), everyMix()])
		for (const c of cases) {
			const a = await ask(c);
			if (a) asked.push(a);
			else unasked.push(c);
		}
}, 180_000);
afterAll(() => {
	process.chdir(repo);
	rmSync(scratch, { recursive: true, force: true });
});
const failing = (wrong: (a: Asked) => boolean) => asked.filter(wrong).map((a) => `${label(a.c)} -> ${a.decision.fingerprint}: ${a.record.error ?? a.record.outcome}`).slice(0, 5);

describe('satisfiability: whatever the tick asks for has an answer', () => {
	it('every question the tick can raise over trips and days off, in any week, has an answer its validators accept the first time (rules out demanding a main lift or a test with no day left that can hold it)', () => {
		const weeks = (action: Decision['action']) => new Set(asked.filter((a) => a.decision.action === action).map((a) => a.c.n)).size;
		expect([weeks('rewrite-days'), weeks('rewrite-week')]).toEqual([13, 12]);
		expect(failing((a) => a.record.outcome !== 'applied' || a.tries !== 1)).toEqual([]);
	});

	it('a judge that fills every day it is not told is off writes on exactly the open days from the first one to change (rules out a day off the message leaves out, or a question with no day to write on)', () => {
		expect(failing((a) => a.open.length === 0 || a.sent.dates.join() !== a.open.join())).toEqual([]);
	});

	it('a rewrite demands every main lift still ahead or missed this week exactly when a day with a barbell is left (rules out dropping the demand for any trip or day off, or keeping it for a barbell day that is off, its session dropped or not)', () => {
		const rewrites = asked.filter((a) => a.decision.action === 'rewrite-days' && a.lifts.length > 0);
		for (const left of [true, false]) expect(rewrites.filter((a) => a.barbellLeft === left).length, `barbell day left: ${left}`).toBeGreaterThan(100);
		expect(failing((a) => a.decision.action === 'rewrite-days' && a.sent.lifts.toSorted().join() !== (a.barbellLeft ? a.lifts : []).join())).toEqual([]);
	});

	it('no day the message places at home is called away in its note, and none on the road is called home (rules out a note that contradicts the places beside it)', () => {
		const told = (a: Asked, opening: string) => a.sent.note.split('\n').filter((line) => line.startsWith(opening)).flatMap((line) => line.match(/\d{4}-\d\d-\d\d/g) ?? []);
		const atHome = (a: Asked, date: string) => a.sent.options.get(date)?.join() === 'home';
		expect(asked.filter((a) => told(a, 'At home').length > 0 && told(a, 'Away').length > 0).length).toBeGreaterThan(10);
		expect(failing((a) => told(a, 'Away').some((date) => atHome(a, date)) || told(a, 'At home').some((date) => !atHome(a, date)))).toEqual([]);
	});

	it('from the week before, a written week is asked about whenever a planned day does not fit, naming exactly the days that do not (rules out proofs that pass because a trip next week is never asked about)', () => {
		const before = (c: Case) => c.written && c.today < mondayOf(c.n);
		// why: not every session of the block plan is at home (week 8 has one at the gym), so a day at home can be the misfit
		const misfits = (c: Case) => {
			const day = new Map(c.days.map((d, i) => [addDays(mondayOf(c.n), i), d]));
			return block.get(c.n)!.filter((s) => (day.get(s.date) === 'back' ? 'hotel' : s.location) !== (day.get(s.date) === 'hotel' ? 'hotel' : 'home')).map((s) => s.date);
		};
		const named = (a: Asked) => a.decision.signals.flatMap((s) => (s.kind === 'awayUnplanned' ? s.dates : []));
		const trips = asked.filter((a) => before(a.c) && misfits(a.c).length > 0);
		expect(new Set(trips.map((a) => a.c.n)).size).toBe(12);
		expect(trips.filter((a) => !a.c.days.includes('off')).length, 'asked for the trip alone').toBeGreaterThan(1000);
		expect(failing((a) => before(a.c) && (a.decision.action !== 'rewrite-days' || named(a).join() !== misfits(a.c).join()))).toEqual([]);
		expect(unasked.filter((c) => before(c) && misfits(c).length > 0 && c.days.some((day) => !isOff(day))).map(label).slice(0, 5)).toEqual([]);
	});
});

describe('both proofs over whole nights: decide, act, the files and the log are the real ones', () => {
	const weeksIn = (dir: string) => readdirSync(dir).map((name) => PlanWeek.parse(JSON.parse(readFileSync(path.join(dir, name), 'utf8'))));

	it.each(weekNumbers.slice(1))('a trip from tonight through week %i, set on each night of the week before and cancelled the next: each night one question per week is answered the first time, the app can load what is left, and nothing more is asked up to that Thursday (rules out two answers that clash, a second question on Monday, or an answer that leaves the week not fitting)', async (n) => {
		for (let i = 0; i < 7; i++) {
			const first = addDays(mondayOf(n - 1), i);
			for (const dir of ['plan', 'head-coach']) rmSync(dir, { recursive: true, force: true });
			for (const dir of ['plan', 'head-coach/weeks']) mkdirSync(dir, { recursive: true });
			for (const w of weekNumbers) writeFileSync(`plan/${file(w)}`, JSON.stringify(block.get(w)));
			for (const w of [n - 1, n]) writeFileSync(`head-coach/weeks/${file(w)}`, JSON.stringify(block.get(w)));
			const records = [...block.values()].flat().filter((s) => s.date < first).map((s) => saved(s.date));
			const log: DecisionRecord[] = [];
			const night = async (today: string, calendar: LocationCalendar) => {
				writeFileSync('head-coach/locations.json', JSON.stringify(calendar));
				const { plan, coachWeeks } = readLivePlan();
				const decisions = decide({ today, blockStart, plan, coachWeeks, records, calendar, handled: handledFingerprints(log) });
				const due = [n - 1, n].filter((w) => plan.some((s) => s.week === w && s.date >= today && (calendar[s.date] ?? 'home') !== s.location));
				expect(decisions.map((d) => [d.action, d.week]), `set ${first}, night of ${today}`).toEqual(due.map((w) => ['rewrite-days', w]));
				for (const d of decisions) {
					const record = await act(d, today, 'test/judge', undefined, { plan, records });
					expect([record.outcome, record.attempts, record.error], `set ${first}, night of ${today}, week ${d.week}`).toEqual(['applied', 1, undefined]);
					log.push(record);
				}
				expect(servePlan(weeksIn('plan'), weeksIn('head-coach/weeks')).problems, `set ${first}, after ${today}`).toEqual([]);
				return due;
			};
			const trip: LocationCalendar = Object.fromEntries(Array.from({ length: 13 }, (_, d) => addDays(first, d)).filter((date) => date <= addDays(mondayOf(n), 5)).map((date) => [date, 'hotel']));
			expect(await night(first, trip), `set ${first}`).toContain(n);
			expect(await night(addDays(first, 1), {}), `cancelled the night after ${first}`).toContain(n);
			for (let today = addDays(first, 2); today <= addDays(mondayOf(n), 3); today = addDays(today, 1)) expect(await night(today, {}), `set ${first}, night of ${today}`).toEqual([]);
		}
	});
});
