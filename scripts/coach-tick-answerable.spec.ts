import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withAway, type AwayRecord } from '#lib/domain/away.ts';
import { addDays } from '#lib/domain/calendar.ts';
import { decide, type Decision } from '#lib/domain/coach-decide.ts';
import type { DecisionRecord } from '#lib/domain/coach-updates.ts';
import { equipmentProblems, type LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type Location, type PlanSession } from '#lib/domain/plan.ts';
import { servePlan } from '#lib/domain/serve-plan.ts';
import { plannedTestWork, testBlock } from './fixtures/planned-tests.ts';

// why: the proof that whatever the tick asks for has a valid answer. decide, act, the message, coach()'s validators and the merge are the real ones; only the model is a stand-in. It knows nothing but the message it is sent and what each test is, so a demand the message makes impossible, or a day off it leaves out, shows here as a refused or wrong answer. It is honest: a test's id goes only on that test's real work, and only where the place has what the work needs. A test it can place nowhere it leaves out, whatever the message demands
interface Sent {
	message: string;
	options: Map<string, Location[]>;
	lifts: string[];
	tests: string[];
	note: string;
	dates: string[];
}
const judge = vi.hoisted(() => ({ sent: [] as unknown[] }));
vi.mock('./head-coach/gateway.ts', () => ({ viaGateway: () => true, runGateway: async (message: string) => answer(message) }));

const testWork = plannedTestWork('e2e/fixtures/plan');
const barbell: readonly Location[] = ['home', 'rec', 'globo'];
// why: asked of the validator that judges the answer, not of the code that decides what to demand
const canHold = (id: string, location: Location) => equipmentProblems({ id: 'evo5-w01-mon', date: '2026-11-30', week: 1, title: id, why: id, signedBy: [], location, blocks: [testBlock(testWork, id)] }).length === 0;

function answer(message: string) {
	const part = (tag: string) => message.split(`<${tag}>\n`)[1]?.split(`\n</${tag}>`)[0] ?? '';
	const week = Number(/write week (\d+)/i.exec(message)![1]);
	const from = /Return only the sessions from (\S+) onward/.exec(message)?.[1] ?? '';
	const options = new Map([...part('where').matchAll(/^(\d{4}-\d\d-\d\d) \(\w+\): (.+)$/gm)].map((m) => [m[1]!, m[2]!.split(' or ') as Location[]]));
	const note = part('change');
	const off = new Set(/Time off: .*/.exec(note)?.[0].match(/\d{4}-\d\d-\d\d/g) ?? []);
	for (const line of part('athlete_record').split('\n').filter((l) => l.startsWith('{'))) {
		const day = JSON.parse(line) as { date: string; state: string };
		if (day.state === 'off') off.add(day.date);
	}
	const lifts = /as percentSets: ([^.]+)\./.exec(part('keep_lifts'))?.[1]!.split(', ') ?? [];
	const tests = [...part('tests').matchAll(/^(\d{4}-\d\d-\d\d) .*: tests (\[[^\]]*\])/gm)].flatMap((m) => (JSON.parse(m[2]!) as string[]).map((id) => ({ id, date: m[1]! })));
	const open = [...options].filter(([date]) => date >= from && !off.has(date)).map(([date, places]) => ({ date, places, ids: [] as string[] }));
	for (const { id, date } of tests) {
		const fits = open.filter((day) => day.places.some((place) => [...day.ids, id].every((each) => canHold(each, place))));
		(fits.find((day) => day.date === date) ?? fits[0])?.ids.push(id);
	}
	const easy = { name: 'Easy run', kind: 'conditioning', minutes: 20, hard: false, prescriptions: [{ kind: 'steady', movement: 'run', minutes: 20 }] };
	const heavy = (lift: string) => ({ name: 'Main lift', kind: 'strength', minutes: 15, hard: true, restSeconds: 180, prescriptions: [{ kind: 'percentSets', lift, trainingMax: 100, sets: [{ pct: 0.65, reps: 5, amrap: false }] }] });
	const sessions = open.map(({ date, places, ids }) => {
		const fit = places.filter((place) => ids.every((id) => canHold(id, place)));
		const location = fit.find((place) => barbell.includes(place)) ?? fit[0]!;
		return { date, week, title: 'Answer', why: 'Keeps the week going.', rpe: 6, location, ...(ids.length > 0 ? { tests: ids } : {}), blocks: [easy, ...(barbell.includes(location) ? lifts.map(heavy) : []), ...ids.map((id) => testBlock(testWork, id))] };
	});
	judge.sent.push({ message, options, lifts, tests: tests.map((t) => t.id), note, dates: sessions.map((s) => s.date) } satisfies Sent);
	return { output: { sessions }, costUsd: 0, seconds: 0 };
}
const { act, decideCalendar, handledFingerprints, readLivePlan } = await import('./coach-tick.ts');

// why: the frozen block plan; every trip and day off is invented
const repo = process.cwd();
const blockStart = '2026-11-30';
const weekNumbers = Array.from({ length: 13 }, (_, i) => i + 1);
const file = (n: number) => `week-${String(n).padStart(2, '0')}.json`;
const block = new Map(weekNumbers.map((n) => [n, PlanWeek.parse(JSON.parse(readFileSync(`e2e/fixtures/plan/${file(n)}`, 'utf8')))]));
const blockWeek = (n: number) => block.get(n) ?? [];
const mondayOf = (n: number) => addDays(blockStart, (n - 1) * 7);
const liftsOn = (s: PlanSession) => s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p.lift as string] : [])));

let serial = 0;
const stamp = () => ({ id: `01a2a000-0000-7000-8000-${String(++serial).padStart(12, '0')}`, loggedAt: '2026-12-01T00:00:00.000Z', deviceId: 'fixture', revision: 1 });
const saved = (date: string) => ({ kind: 'session', sessionDate: date, ...stamp() }) as AnyRecord;
const stay = (from: string, to: string, place: Location, loggedAt = '2026-12-01T00:00:00.000Z'): AwayRecord => ({ kind: 'away', from, to, place, ...stamp(), loggedAt });
const off = (date: string) => ({ kind: 'timeOff', from: date, to: date, reason: 'unavailable', ...stamp() }) as AnyRecord;

// why: what a day still ahead can be. home: nothing set; set: home, said by the athlete, which only the app's record holds because the calendar leaves it out; either: a choice, as the athlete's real calendar file has and no record can; dropped: off, and an earlier rewrite already took its session away; empty: a rest day at home; back: planned for a trip that was then cancelled
type Trip = 'hotel' | 'globo' | 'outdoor' | 'either' | 'set';
type Day = Trip | 'home' | 'off' | 'dropped' | 'empty' | 'back';
const chosen: Record<Trip, Location | Location[]> = { hotel: 'hotel', globo: 'globo', outdoor: 'outdoor', either: ['globo', 'outdoor'], set: 'home' };
const isTrip = (day: Day): day is Trip => day in chosen;
const isOff = (day: Day) => day === 'off' || day === 'dropped';
// why: the weeks whose block plan tests, at the rec center, what home has no rower for
const recWeeks = [8, 10];
const placesOn = (n: number, day: Day): Location[] => (isTrip(day) ? [chosen[day]].flat() : recWeeks.includes(n) ? ['home', 'rec'] : ['home']);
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
	places: Map<string, Location[]>;
	barbellLeft: boolean;
	lifts: string[];
	held: string[];
	unheld: string[];
	// why: what the tick would still raise about places once the answer is live
	movedAgain: Decision[];
}
async function ask(c: Case): Promise<Asked | undefined> {
	const dates = [0, 1, 2, 3, 4, 5].map((i) => addDays(mondayOf(c.n), i));
	const ahead = new Map(dates.filter((date) => date >= c.today).map((date, i) => [date, c.days[i]!]));
	const week = block
		.get(c.n)!
		.filter((s) => !['dropped', 'empty'].includes(ahead.get(s.date) ?? ''))
		.map((s): PlanSession => (ahead.get(s.date) === 'back' ? { ...s, location: 'hotel' } : s));
	const trips = [...ahead].flatMap(([date, day]) => (isTrip(day) ? [{ date, place: chosen[day] }] : []));
	const stays = trips.flatMap(({ date, place }) => (Array.isArray(place) ? [] : [stay(date, date, place)]));
	const choices: LocationCalendar = Object.fromEntries(trips.flatMap(({ date, place }) => (Array.isArray(place) ? [[date, place]] : [])));
	const calendar = withAway(choices, stays);
	const before = block.get(c.n - 1) ?? [];
	const behind = week.filter((s) => s.date < c.today);
	const records = [...stays, ...before.map((s) => saved(s.date)), ...behind.map((s) => (c.past === 'saved' ? saved(s.date) : off(s.date))), ...[...ahead].flatMap(([date, day]) => (isOff(day) ? [off(date)] : []))];
	const plan = [...before, ...week];
	for (const dir of ['plan', 'head-coach']) rmSync(dir, { recursive: true, force: true });
	for (const dir of ['plan', 'head-coach/weeks']) mkdirSync(dir, { recursive: true });
	writeFileSync(`plan/${file(c.n)}`, JSON.stringify(block.get(c.n)));
	if (c.written) writeFileSync(`head-coach/weeks/${file(c.n)}`, JSON.stringify(week));
	writeFileSync('head-coach/locations.json', JSON.stringify(calendar));
	const look = (today: string, live: PlanSession[], coachWeeks: number[]) => decide({ today, blockStart, plan: live, coachWeeks, records, calendar: decideCalendar(calendar, live, blockWeek, records), handled: [] });
	const decision = look(c.today, plan, c.written ? weekNumbers : []).find((d) => d.week === c.n);
	if (!decision) return undefined;
	judge.sent = [];
	const record = await act(decision, c.today, 'test/judge', undefined, { plan, records });
	const from = decision.action === 'rewrite-days' ? decision.from : mondayOf(c.n);
	const open = [...ahead].filter(([date, day]) => date >= from && !isOff(day)).map(([date]) => date);
	const lifts = new Set([...week.filter((s) => s.date >= from), ...(c.past === 'off' ? behind : [])].flatMap(liftsOn));
	const places = new Map([...ahead].map(([date, day]) => [date, placesOn(c.n, day)]));
	const openTo = (fits: (place: Location) => boolean) => open.some((date) => places.get(date)!.some(fits));
	const ids = testWork.filter((t) => t.week === c.n && t.date >= from).map((t) => t.id);
	const holdable = (id: string) => openTo((place) => canHold(id, place));
	const live = record.outcome === 'applied' ? PlanWeek.parse(JSON.parse(readFileSync(`head-coach/weeks/${file(c.n)}`, 'utf8'))) : [];
	const movedAgain = look(c.today > mondayOf(c.n) ? c.today : mondayOf(c.n), [...before, ...live], weekNumbers).filter((d) => d.signals.some((s) => s.kind === 'awayUnplanned'));
	return {
		c,
		decision,
		record,
		sent: judge.sent[0] as Sent,
		tries: judge.sent.length,
		open,
		places,
		barbellLeft: openTo((place) => barbell.includes(place)),
		lifts: [...lifts].toSorted(),
		held: ids.filter(holdable).toSorted(),
		unheld: ids.filter((id) => !holdable(id)).toSorted(),
		movedAgain
	};
}

type Span = readonly [number, number] | undefined;
const spans = (length: number): Span[] => [undefined, ...Array.from({ length }, (_, i) => Array.from({ length: length - i }, (__, j) => [i, i + j] as const)).flat()];
const mixes = (length: number, trips: Span[], away: Trip = 'hotel'): Day[][] => {
	const within = (span: Span, i: number) => span !== undefined && i >= span[0] && i <= span[1];
	const all = trips.flatMap((trip) => spans(length).map((free) => Array.from({ length }, (_, i): Day => (within(free, i) ? 'off' : within(trip, i) ? away : 'home'))));
	return [...new Map(all.map((days) => [days.join(), days])).values()];
};
const anyDays = (states: readonly Day[], length: number): Day[][] => (length === 0 ? [[]] : anyDays(states, length - 1).flatMap((days) => states.map((s) => [...days, s])));

// why: weeks 2 to 11 have their main lifts on the same weekdays. So every week is asked about as a whole, on the Sunday before if written and the Friday before if not, with every stretch of days off and any stay that lasts to Saturday (or none, or all week); and the weeks of each shape (1, 3, 12, 13, and the two that test at the rec center) on each of their days, with every stay
const everyWeek = function* (): Generator<Case> {
	for (const n of [1, 3, ...recWeeks, 12, 13]) for (let i = 0; i < 6; i++) for (const days of mixes(6 - i, spans(6 - i))) yield { n, today: addDays(mondayOf(n), i), days, past: 'off', written: true };
	for (const n of weekNumbers.slice(1)) {
		for (const days of mixes(6, spans(6).filter((s) => !s || s[1] === 5))) yield { n, today: addDays(mondayOf(n), -1), days, past: 'saved', written: true };
		for (const days of mixes(6, [undefined, [0, 5]])) yield { n, today: addDays(mondayOf(n), -3), days, past: 'saved', written: false };
	}
};
// why: what a place has decides which tests it can hold, so every week is also written for a whole week at each other place, and the rec-center weeks for every stay there
const everyPlace = function* (): Generator<Case> {
	for (const away of ['globo', 'outdoor', 'either', 'set'] as const)
		for (const n of weekNumbers.slice(1)) {
			const stays: Span[] = recWeeks.includes(n) ? spans(6).slice(1) : [[0, 5]];
			for (const days of mixes(6, stays, away)) yield { n, today: addDays(mondayOf(n), -3), days, past: 'saved', written: false };
		}
};
// why: the shapes a next week can have (full, a test at the rec center, retest, last), asked about the Sunday before with every mix of days at home, away and planned for a trip since cancelled; where a test needs the rec center, home said by the athlete differs from nothing set, so there it is every mix of any two kinds of day
const nextWeekTrips = function* (): Generator<Case> {
	for (const n of [3, 12, 13]) for (const days of anyDays(['home', 'hotel', 'back'], 6)) yield { n, today: addDays(mondayOf(n), -1), days, past: 'saved', written: true };
	const kinds: Day[] = ['home', 'set', 'hotel', 'back'];
	const pairs = kinds.flatMap((a, i) => kinds.slice(i + 1).flatMap((b) => anyDays([a, b], 6)));
	for (const n of recWeeks) for (const days of new Map(pairs.map((d) => [d.join(), d])).values()) yield { n, today: addDays(mondayOf(n), -1), days, past: 'saved', written: true };
};
// why: week 3 has a main lift on Friday, and week 8 a main lift and the row, so from Thursday on every mix of days decides whether each can be kept
const everyMix = function* (): Generator<Case> {
	const mixed: [number, Day[]][] = [[3, ['home', 'hotel', 'globo', 'off', 'dropped', 'empty', 'back']], [8, ['home', 'set', 'outdoor', 'off', 'dropped', 'back']]];
	for (const [n, mix] of mixed)
		for (const i of [3, 4, 5]) for (const days of anyDays(mix, 6 - i)) yield { n, today: addDays(mondayOf(n), i), days, past: 'off', written: true };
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
	for (const cases of [everyWeek(), everyPlace(), nextWeekTrips(), everyMix()])
		for (const c of cases) {
			const a = await ask(c);
			if (a) asked.push(a);
			else unasked.push(c);
		}
}, 300_000);
afterAll(() => {
	process.chdir(repo);
	rmSync(scratch, { recursive: true, force: true });
});
const failing = (wrong: (a: Asked) => boolean) => asked.filter(wrong).map((a) => `${label(a.c)} -> ${a.decision.fingerprint}: ${a.record.error ?? a.record.outcome}`).slice(0, 5);

describe('satisfiability: whatever the tick asks for has an answer', () => {
	it('every question the tick can raise over trips and days off, in any week, has an answer its validators accept the first time (rules out demanding a main lift or a test with no day left that can hold it, or a rec-center test in a week that offers only home)', () => {
		const weeks = (action: Decision['action']) => new Set(asked.filter((a) => a.decision.action === action).map((a) => a.c.n)).size;
		expect([weeks('rewrite-days'), weeks('rewrite-week')]).toEqual([13, 12]);
		expect(failing((a) => a.record.outcome !== 'applied' || a.tries !== 1)).toEqual([]);
	});

	it('the message demands exactly the tests ahead that some open day can hold; the rest it says to leave out, and the decision record names them (rules out demanding a test only a day off or a past day could hold, dropping one a trip leaves room for, or losing one without a trace)', () => {
		for (const id of ['row-5k', 'most-improved-wod-3-cardio']) {
			expect(asked.filter((a) => a.held.includes(id)).length, `${id} can be held`).toBeGreaterThan(50);
			expect(asked.filter((a) => a.unheld.includes(id)).length, `${id} cannot be held`).toBeGreaterThan(20);
		}
		expect(asked.filter((a) => a.held.length > 0 && a.unheld.length > 0).length, 'one held, one not').toBeGreaterThan(20);
		const leftOut = (a: Asked) => a.sent.message.split('<tests_left_out>\n')[1]?.split('\n</tests_left_out>')[0] ?? '';
		expect(failing((a) => a.sent.tests.toSorted().join() !== a.held.join())).toEqual([]);
		expect(failing((a) => (a.record.testsLeftOut ?? []).toSorted().join() !== a.unheld.join())).toEqual([]);
		expect(failing((a) => a.unheld.some((id) => !leftOut(a).includes(id)) || a.held.some((id) => leftOut(a).includes(id)))).toEqual([]);
		expect(failing((a) => (leftOut(a) !== '') !== (a.unheld.length > 0) || (leftOut(a) !== '' && !/leave them out.*no session/i.test(leftOut(a))))).toEqual([]);
	});

	it("a day the athlete set nothing for offers home, and in weeks 8 and 10 the rec center too; a place the athlete set stands alone (rules out offering the rec center in every week, only on the test's own day, or over what the athlete said)", () => {
		expect([...new Set(asked.flatMap((a) => [...a.places.values()].map((places) => places.join(' or '))))].toSorted()).toEqual(['globo', 'globo or outdoor', 'home', 'home or rec', 'hotel', 'outdoor']);
		expect(failing((a) => [...a.places].some(([date, places]) => a.sent.options.get(date)?.toSorted().join() !== places.toSorted().join()))).toEqual([]);
	});

	it('once its answer is live, the tick does not ask to move any day of that week (rules out a rec-center test called home the next night)', () => {
		expect(asked.filter((a) => a.sent.tests.includes('row-5k') && a.c.days.every((day) => day === 'home' || day === 'off')).length).toBeGreaterThan(10);
		expect(failing((a) => a.movedAgain.length > 0)).toEqual([]);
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
		const atHome = (a: Asked, date: string) => a.sent.options.get(date)?.includes('home') ?? false;
		expect(asked.filter((a) => told(a, 'At home').length > 0 && told(a, 'Away').length > 0).length).toBeGreaterThan(10);
		expect(failing((a) => told(a, 'Away').some((date) => atHome(a, date)) || told(a, 'At home').some((date) => !atHome(a, date)))).toEqual([]);
	});

	it('from the week before, a written week is asked about whenever a planned day does not fit, naming exactly the days that do not (rules out proofs that pass because a trip next week is never asked about)', () => {
		const before = (c: Case) => c.written && c.today < mondayOf(c.n);
		// why: a session at the gym its week's test needs fits a day with nothing set, and not one the athlete set to home
		const misfits = (c: Case) => {
			const day = new Map(c.days.map((d, i) => [addDays(mondayOf(c.n), i), d]));
			return blockWeek(c.n).filter((s) => !placesOn(c.n, day.get(s.date)!).includes(day.get(s.date) === 'back' ? 'hotel' : s.location)).map((s) => s.date);
		};
		const named = (a: Asked) => a.decision.signals.flatMap((s) => (s.kind === 'awayUnplanned' ? s.dates : []));
		const trips = asked.filter((a) => before(a.c) && misfits(a.c).length > 0);
		expect(new Set(trips.map((a) => a.c.n)).size).toBe(12);
		expect(trips.filter((a) => !a.c.days.includes('off')).length, 'asked for the trip alone').toBeGreaterThan(1000);
		for (const n of recWeeks) {
			const testDay = blockWeek(n).findIndex((s) => s.location === 'rec');
			const { date } = blockWeek(n)[testDay]!;
			expect(date).toBe(addDays(mondayOf(n), testDay));
			const on = (day: Day) => trips.filter((a) => a.c.n === n && a.c.days[testDay] === day);
			expect(Math.min(on('set').length, on('home').length), `week ${n}`).toBeGreaterThan(50);
			expect([on('set').every((a) => named(a).includes(date)), on('home').some((a) => named(a).includes(date))], `week ${n}: the test's day set to home, then with nothing set`).toEqual([true, false]);
		}
		expect(failing((a) => before(a.c) && (a.decision.action !== 'rewrite-days' || named(a).join() !== misfits(a.c).join()))).toEqual([]);
		expect(unasked.filter((c) => before(c) && misfits(c).length > 0 && c.days.some((day) => !isOff(day))).map(label).slice(0, 5)).toEqual([]);
	});
});

describe('both proofs over whole nights: decide, act, the files and the log are the real ones', () => {
	const weeksIn = (dir: string) => readdirSync(dir).map((name) => PlanWeek.parse(JSON.parse(readFileSync(path.join(dir, name), 'utf8'))));

	// why: the two ways the app ends a trip: Remove, after which nothing is set, and Change to home, which is a place the athlete set
	const ends = weekNumbers.slice(1).flatMap((n) => (['removed', 'changed to home'] as const).map((end) => [n, end] as const));

	it.each(ends)('a trip from tonight through week %i, set on each night of the week before and %s the next: each night one question per week is answered the first time, the app can load what is left, and nothing more is asked up to that Thursday (rules out two answers that clash, a second question on Monday, an answer that leaves the week not fitting, a rec-center test lost for good to a removed trip, or one put on a day the athlete set to home)', async (n, end) => {
		for (let i = 0; i < 7; i++) {
			const first = addDays(mondayOf(n - 1), i);
			for (const dir of ['plan', 'head-coach']) rmSync(dir, { recursive: true, force: true });
			for (const dir of ['plan', 'head-coach/weeks']) mkdirSync(dir, { recursive: true });
			for (const w of weekNumbers) writeFileSync(`plan/${file(w)}`, JSON.stringify(block.get(w)));
			for (const w of [n - 1, n]) writeFileSync(`head-coach/weeks/${file(w)}`, JSON.stringify(block.get(w)));
			const trained = [...block.values()].flat().filter((s) => s.date < first).map((s) => saved(s.date));
			const log: DecisionRecord[] = [];
			const night = async (today: string, stays: AwayRecord[], set: Location | undefined) => {
				const records = [...trained, ...stays];
				const calendar = withAway({}, stays);
				writeFileSync('head-coach/locations.json', JSON.stringify(calendar));
				const { plan, coachWeeks } = readLivePlan();
				const decisions = decide({ today, blockStart, plan, coachWeeks, records, calendar: decideCalendar(calendar, plan, blockWeek, records), handled: handledFingerprints(log) });
				const fits = (s: PlanSession) => (set && s.date >= first ? [set] : placesOn(s.week, 'home')).includes(s.location);
				const due = [n - 1, n].filter((w) => plan.some((s) => s.week === w && s.date >= today && !fits(s)));
				expect(decisions.map((d) => [d.action, d.week]), `set ${first}, night of ${today}`).toEqual(due.map((w) => ['rewrite-days', w]));
				for (const d of decisions) {
					const record = await act(d, today, 'test/judge', undefined, { plan, records });
					expect([record.outcome, record.attempts, record.error], `set ${first}, night of ${today}, week ${d.week}`).toEqual(['applied', 1, undefined]);
					log.push(record);
				}
				expect(servePlan(weeksIn('plan'), weeksIn('head-coach/weeks')).problems, `set ${first}, after ${today}`).toEqual([]);
				return due;
			};
			const trip = stay(first, addDays(mondayOf(n), 5), 'hotel');
			const later = `${addDays(first, 1)}T00:00:00.000Z`;
			const over = end === 'removed' ? [{ ...trip, revision: 2, deletedAt: later }] : [trip, stay(trip.from, trip.to, 'home', later)];
			const after = end === 'removed' ? undefined : 'home';
			expect(await night(first, [trip], 'hotel'), `set ${first}`).toContain(n);
			expect(await night(addDays(first, 1), over, after), `${end} the night after ${first}`).toContain(n);
			for (let today = addDays(first, 2); today <= addDays(mondayOf(n), 3); today = addDays(today, 1)) expect(await night(today, over, after), `set ${first}, night of ${today}`).toEqual([]);
			const recTests = testWork.filter((t) => t.week === n && t.location === 'rec').map((t) => t.id);
			expect(recTests.length > 0).toBe(recWeeks.includes(n));
			const left = weeksIn('head-coach/weeks').flat().filter((s) => s.week === n).flatMap((s) => s.tests ?? []);
			expect(recTests.filter((id) => left.includes(id)), `set ${first}: the tests that need the rec center`).toEqual(after === 'home' ? [] : recTests);
		}
	});
});
