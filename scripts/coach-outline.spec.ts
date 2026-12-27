import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withAway, type AwayRecord } from '#lib/domain/away.ts';
import { addDays } from '#lib/domain/calendar.ts';
import { coachUpdates, type DecisionRecord } from '#lib/domain/coach-updates.ts';
import { equipment, equipmentProblems } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type Location, type PlanSession } from '#lib/domain/plan.ts';
import { plannedTestWork, testBlock } from './fixtures/planned-tests.ts';
import { aheadSections, decideOutline, outlineFrom, outlineProblems, outlineTask, testsOf, weekWithMoves, type OutlineAnswer, type OutlineDecision, type OutlineInput } from './head-coach/outline.ts';
import { withTestPlaces } from './head-coach/tests.ts';

const gateway = vi.hoisted(() => ({ answers: [] as unknown[], messages: [] as string[] }));
vi.mock('./head-coach/gateway.ts', () => ({
	viaGateway: () => true,
	runGateway: async (message: string) => {
		gateway.messages.push(message);
		if (gateway.answers.length === 0) throw new Error('more model calls than the test allowed');
		const next = gateway.answers.shift();
		if (next instanceof Error) throw next;
		return { output: next, costUsd: 0.01, seconds: 2 };
	}
}));
beforeEach(() => {
	gateway.answers = [];
	gateway.messages = [];
});
const { actOutline, decideCalendar, endedOutline } = await import('./coach-tick.ts');
const { refusedDecisions } = await import('./coach-publish.ts');

// why: the frozen block plan. The stay of 2027-01-11 to 01-14 is the athlete's real one; every other trip and day off is invented
const blockStart = '2026-11-30';
const weekNumbers = Array.from({ length: 13 }, (_, i) => i + 1);
const blockPlan = new Map(weekNumbers.map((n) => [n, PlanWeek.parse(JSON.parse(readFileSync(`e2e/fixtures/plan/week-${String(n).padStart(2, '0')}.json`, 'utf8')))]));
const block = (n: number) => blockPlan.get(n) ?? [];
const dayOf = (n: number, i: number) => addDays(blockStart, (n - 1) * 7 + i);
const testWork = plannedTestWork('e2e/fixtures/plan');

let serial = 0;
const stamp = () => ({ id: `01a2a000-0000-7000-8000-${String(++serial).padStart(12, '0')}`, loggedAt: new Date(Date.parse('2026-12-01T00:00:00Z') + serial * 1000).toISOString(), deviceId: 'fixture', revision: 1 });
const stay = (from: string, to: string, place: Location): AwayRecord => ({ kind: 'away', from, to, place, ...stamp() });
const off = (from: string, to = from) => ({ kind: 'timeOff', from, to, reason: 'unavailable', ...stamp() }) as AnyRecord;
const wholeWeek = (n: number, place: Location) => stay(dayOf(n, 0), dayOf(n, 5), place);
const theStay = () => stay('2027-01-11', '2027-01-14', 'outdoor');

const upTo = (n: number) => new Map(weekNumbers.filter((w) => w <= n).map((w) => [w, block(w)]));
const at = (today: string, records: readonly AnyRecord[], written: ReadonlyMap<number, PlanSession[]>, decisions: readonly DecisionRecord[] = []): OutlineInput => ({
	today,
	blockStart,
	block,
	written,
	calendar: withAway({}, records.filter((r): r is AwayRecord => 'kind' in r && r.kind === 'away')),
	records,
	decisions
});
const answerTo = (d: OutlineDecision, pick: (weeks: number[], id: string) => number = (weeks) => weeks[0]!): OutlineAnswer => ({
	weeks: d.losses.filter((l) => d.open.includes(l.week)).map((l) => ({ week: l.week, intent: `Intent for week ${l.week}.` })),
	tests: d.moves.map((m) => ({ id: m.id, week: pick(m.weeks, m.id) }))
});
const logged = (d: OutlineDecision, today: string, answer?: OutlineAnswer): DecisionRecord => ({
	at: `${today}T07:00:00.000Z`, today, fingerprint: d.fingerprint, action: 'outline', week: d.week, signals: [], model: 'test/judge', costUsd: 0, seconds: 0,
	...(answer ? { outcome: 'applied', outline: outlineFrom(d, answer) } : { outcome: 'failed', error: 'refused' })
});
// why: asked, and answered with a valid answer; a test that meant to start from an outline must not start from nothing
const applied = (input: OutlineInput, pick?: (weeks: number[], id: string) => number): DecisionRecord => {
	const d = decideOutline(input);
	if (!d) throw new Error('expected an outline question');
	const answer = answerTo(d, pick);
	expect(outlineProblems(d, answer)).toEqual([]);
	return logged(d, input.today, answer);
};
const demanded = (input: OutlineInput, week: number) => testsOf(input, week, dayOf(week, 0)).flatMap((t) => t.ids);

describe('claim 1: a coming week is asked about when it cannot hold its main lifts or one of its tests', () => {
	it("the athlete's real stay, running paths Monday to Thursday of week 7, asks about week 7 and names the squat and the press, not the deadlift (rules out counting days away without asking what they held)", () => {
		const d = decideOutline(at('2026-12-26', [theStay()], upTo(5)));
		expect(d?.losses.map((l) => ({ week: l.week, lifts: l.lifts.toSorted(), tests: l.tests, dates: l.days.map((x) => x.date) }))).toEqual([{ week: 7, lifts: ['back_squat', 'shoulder_press'], tests: [], dates: ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14'] }]);
		expect(d?.open).toEqual([6, 7, 8, 9, 10, 11, 12, 13]);
	});

	// why: the rule as the brief states it, worked out here from the block plan and the equipment, over all 64 sets of days in every week
	const canHold = (id: string, location: Location) => equipmentProblems({ id: 'evo5-w01-mon', date: blockStart, week: 1, title: id, why: id, signedBy: [], location, blocks: [testBlock(testWork, id)] }).length === 0;
	const liftsOn = (s: PlanSession | undefined): string[] => s?.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p.lift as string] : []))) ?? [];
	it.each(['off', 'hotel', 'outdoor', 'globo', 'home'] as const)('any set of days %s, in every week: asked exactly when the lift days lost outnumber the other free barbell days, or a test has no open day, naming those lifts and tests (rules out asking for any lost lift day, forgetting a barbell gym counts, or forgetting tests)', (kind) => {
		const wrong: string[] = [];
		let asks = 0;
		for (const n of weekNumbers.slice(1))
			for (let set = 0; set < 64; set++) {
				const hit = [0, 1, 2, 3, 4, 5].filter((i) => (set >> i) & 1);
				const records = hit.map((i) => (kind === 'off' ? off(dayOf(n, i)) : stay(dayOf(n, i), dayOf(n, i), kind)));
				const rec = block(n).some((s) => s.location === 'rec');
				const places = [0, 1, 2, 3, 4, 5].map((i): Location[] => (hit.includes(i) ? (kind === 'off' ? [] : [kind]) : rec ? ['home', 'rec'] : ['home']));
				const lifts = places.map((_, i) => liftsOn(block(n).find((s) => s.date === dayOf(n, i))));
				const barbell = places.map((p) => p.some((x) => equipment[x].barbell));
				const lostDays = lifts.filter((l, i) => l.length > 0 && !barbell[i]);
				const spare = barbell.filter((b, i) => b && lifts[i]!.length === 0).length;
				const lostLifts = lostDays.length > spare ? [...new Set(lostDays.flat())].toSorted() : [];
				const lostTests = block(n).flatMap((s) => s.tests ?? []).filter((id) => !places.flat().some((p) => canHold(id, p))).toSorted();
				const d = decideOutline(at(dayOf(n - 1, 2), records, upTo(n - 1)));
				const expected = lostLifts.length + lostTests.length > 0 ? [[n, lostLifts, lostTests]] : [];
				if (expected.length > 0) asks++;
				if (JSON.stringify(d?.losses.map((l) => [l.week, l.lifts.toSorted(), l.tests.toSorted()]) ?? []) !== JSON.stringify(expected)) wrong.push(`week ${n}, ${kind} on ${hit}: ${d?.fingerprint}, expected ${JSON.stringify(expected)}`);
			}
		if (kind !== 'globo') expect(asks).toBeGreaterThan(0);
		expect(wrong.slice(0, 5)).toEqual([]);
	});

	it('one hotel day on any day of any week does not ask (rules out an outline for a lift the weekly write can move by itself)', () => {
		const asked = weekNumbers.slice(1).flatMap((n) => [0, 1, 2, 3, 4, 5].map((i) => dayOf(n, i)).filter((date) => decideOutline(at(dayOf(n - 1, 0), [stay(date, date, 'hotel')], upTo(n - 1)))));
		expect(asked).toEqual([]);
	});

	it('a trip in the week that opens tonight, its Monday, is asked about while an unwritten week can still be shaped, and from Tuesday on it is not (rules out losing a trip told on Sunday, or asking about a week under way)', () => {
		const asked = [0, 1, 2, 3, 4, 5, 6].map((i) => decideOutline(at(dayOf(7, i), [wholeWeek(7, 'outdoor')], upTo(7))));
		expect(asked.map((d) => d && [d.losses.map((l) => l.week), d.open])).toEqual([[[7], [8, 9, 10, 11, 12, 13]], ...Array(6).fill(undefined)]);
		expect(decideOutline(at(dayOf(7, 0), [wholeWeek(7, 'outdoor')], upTo(13)))).toBeUndefined();
	});

	it('a week behind, and a trip with every week already written, are not asked about; nor is anything outside the block (rules out an outline that can shape nothing)', () => {
		expect(decideOutline(at('2027-01-19', [wholeWeek(7, 'outdoor')], upTo(8)))).toBeUndefined();
		expect(decideOutline(at('2027-02-15', [wholeWeek(13, 'outdoor')], upTo(13)))).toBeUndefined();
		expect(decideOutline(at('2027-02-24', [wholeWeek(13, 'outdoor')], upTo(12)))).toBeUndefined();
		expect(decideOutline(at('2027-02-15', [wholeWeek(13, 'outdoor')], upTo(12)))?.open).toEqual([13]);
	});
});

describe('claim 2: a question is asked once, and a changed trip is a new one', () => {
	const today = '2026-12-26';
	it('answered, the real stay is not asked about again on any night to the end of the block, as weeks are written each Friday and begin (rules out tying the outline to the weeks still open, or to today)', () => {
		const records = [theStay()];
		const log = [applied(at(today, records, upTo(5)))];
		const again: string[] = [];
		for (let night = today; night <= '2027-02-27'; night = addDays(night, 1)) {
			const week = Math.floor((Date.parse(night) - Date.parse(blockStart)) / 604_800_000) + 1;
			if (decideOutline(at(night, records, upTo(night >= dayOf(week, 4) ? week + 1 : week), log))) again.push(night);
		}
		expect(again).toEqual([]);
	});

	const rowGone = () => wholeWeek(8, 'outdoor');
	const changes: [string, () => AnyRecord[], number[] | undefined][] = [
		['lengthened by a day', () => [stay('2027-01-11', '2027-01-15', 'outdoor')], [7]],
		['moved a week later', () => [stay('2027-01-18', '2027-01-21', 'outdoor')], [8]],
		['moved to another place', () => [stay('2027-01-11', '2027-01-14', 'hotel')], [7]],
		['joined by a second trip', () => [theStay(), rowGone()], [7, 8]],
		['shortened to one day', () => [stay('2027-01-11', '2027-01-11', 'outdoor')], undefined],
		['cancelled', () => [], undefined]
	];
	it.each(changes)('the stay %s: asked again exactly when a loss remains (rules out one question per week number, or a question about nothing)', (_what, now, weeks) => {
		const log = [applied(at(today, [theStay()], upTo(5)))];
		expect(decideOutline(at('2026-12-28', now(), upTo(5), log))?.losses.map((l) => l.week)).toEqual(weeks);
	});

	it('of two trips outlined together, one is cancelled: the other is a new question (rules out half an outline that still stands)', () => {
		const log = [applied(at(today, [theStay(), rowGone()], upTo(5)))];
		expect(decideOutline(at('2026-12-28', [rowGone()], upTo(5), log))?.losses.map((l) => l.week)).toEqual([8]);
	});

	it('two failed tries stop it, one does not, and a trip then lengthened gets tries of its own (rules out paying every night, or a stop that outlives the trip)', () => {
		const records = [theStay()];
		const first = decideOutline(at(today, records, upTo(5)))!;
		const once = [logged(first, today)];
		const second = decideOutline(at('2026-12-27', records, upTo(5), once))!;
		expect(second.losses.map((l) => l.week)).toEqual([7]);
		const twice = [...once, logged(second, '2026-12-27')];
		expect(decideOutline(at('2026-12-28', records, upTo(5), twice))).toBeUndefined();
		expect(decideOutline(at('2027-01-02', records, upTo(6), twice))).toBeUndefined();
		expect(decideOutline(at('2026-12-28', [stay('2027-01-11', '2027-01-15', 'outdoor')], upTo(5), twice))?.losses.map((l) => l.week)).toEqual([7]);
	});
});

describe('claim 3: an outline whose cause ahead changed has no effect', () => {
	const today = '2027-01-04';
	const trip = () => wholeWeek(8, 'outdoor');
	const to = (week: number) => (weeks: number[]) => {
		expect(weeks).toContain(week);
		return week;
	};

	it('while the trip stands the outline reaches a write and the row is demanded only in week 9; cancelled, shortened or moved, no line reaches a write and the row is back in week 8 (rules out an outline that lives until it is deleted, and a test left in its new week)', () => {
		const trips = trip();
		const log = [applied(at(today, [trips], upTo(6)), to(9))];
		const during = at('2027-01-05', [trips], upTo(6), log);
		expect(aheadSections(during, 7)).toContain('Intent for week 8.');
		expect([demanded(during, 8).includes('row-5k'), demanded(during, 9).includes('row-5k')]).toEqual([false, true]);
		for (const now of [[], [{ ...trips, revision: 2, deletedAt: '2027-01-05T00:00:00.000Z' }], [stay(dayOf(8, 0), dayOf(8, 3), 'outdoor')], [wholeWeek(10, 'outdoor')]]) {
			const after = at('2027-01-05', now, upTo(6), log);
			for (const week of [7, 8, 9]) expect(aheadSections(after, week)).not.toContain('Intent for week');
			expect([demanded(after, 8).includes('row-5k'), demanded(after, 9).includes('row-5k')]).toEqual([true, false]);
		}
	});

	it('a trip cancelled ahead, on a night whose commit CI refuses: the ended line, logged on main as failed, still ends the outline once the week has begun, is not logged again, and is no coach update of its own, whether applied or failed: the outline it ended says so, and a failed week stays in the feed (rules out reading only applied lines, or a feed that shows or counts it)', () => {
		const outlined = applied(at(today, [trip()], upTo(6)), to(9));
		const line = endedOutline(at('2027-01-05', [], upTo(6), [outlined]))!;
		const refused = refusedDecisions([outlined], [outlined, line], 'CI refused the week');
		expect(refused.map((r) => [r.action, r.outcome])).toEqual([['outline-ended', 'failed']]);
		const begun = (log: DecisionRecord[]) => at(dayOf(8, 2), [], upTo(7), log);
		expect(aheadSections(begun([outlined]), 8), 'without the line the outline stands').toContain('Intent for week 8.');
		const log = [outlined, ...refused];
		expect(aheadSections(begun(log), 8)).not.toContain('Intent for week');
		expect([demanded(begun(log), 9).includes('row-5k'), endedOutline(at('2027-01-06', [], upTo(6), log))]).toEqual([false, undefined]);
		const failedWeek: DecisionRecord = { ...outlined, today, action: 'rewrite-week', week: 7, fingerprint: 'rewrite-week|w7|next:7', outcome: 'failed', outline: undefined };
		for (const end of [line, ...refused]) {
			expect(coachUpdates([outlined, end], {}).map((u) => [u.action, u.outcome, u.outline?.over])).toEqual([['outline', 'applied', { kind: 'ended', on: '2027-01-05' }]]);
			expect(coachUpdates([failedWeek, end], {}).map((u) => [u.action, u.week, u.outcome, u.retry])).toEqual([['rewrite-week', 7, 'failed', 'tomorrow']]);
		}
	});

	it('days off, or a trip cut short or removed, in a week already begun change nothing (rules out an outline that expires the day its trip starts)', () => {
		const eight = trip();
		const wednesday = `${dayOf(8, 2)}T18:00:00.000Z`;
		const d = decideOutline(at(today, [eight], upTo(6)))!;
		const answer = answerTo(d, to(9));
		const log = [logged(d, today, { ...answer, weeks: [...answer.weeks, { week: 9, intent: 'Intent for week 9.' }] })];
		const without = block(8).map(({ tests: _tests, ...s }) => ({ ...s, location: 'outdoor' as const }));
		const written = new Map([...upTo(7), [8, without] as const]);
		for (const records of [[eight, { ...off(dayOf(8, 4)), loggedAt: wednesday }], [{ ...eight, to: dayOf(8, 1), revision: 2 }], [{ ...eight, revision: 2, deletedAt: wednesday }]]) {
			const input = at(dayOf(8, 3), records, written, log);
			expect(aheadSections(input, 9)).toContain('Intent for week 9.');
			expect(demanded(input, 9)).toContain('row-5k');
			expect(decideOutline(input)).toBeUndefined();
		}
	});
});

describe('claim 4: a moved test has one owner, and is not lost', () => {
	const today = '2027-01-04';
	const trip = () => wholeWeek(8, 'outdoor');
	const nine = (weeks: number[], id: string) => (id === 'row-5k' ? 9 : weeks[0]!);
	const without = (n: number, id: string) => block(n).map((s) => ({ ...s, tests: s.tests?.filter((t) => t !== id) ?? [] }));
	const withRow = (n: number) => block(n).map((s, i) => (i === 3 ? { ...s, location: 'rec' as const, tests: ['row-5k'] } : s));

	it('week 9 written with the row holds it, even once the trip is cancelled; written without it, the row is demanded in week 8, still unwritten (rules out believing the outline over the week)', () => {
		const log = [applied(at(today, [trip()], upTo(6)), nine)];
		for (const records of [[trip()], []]) {
			const kept = at('2027-01-05', records, new Map([...upTo(7), [9, withRow(9)] as const]), log);
			expect([demanded(kept, 8).includes('row-5k'), demanded(kept, 9).includes('row-5k')], `trips: ${records.length}`).toEqual([false, true]);
			const dropped = at('2027-01-05', records, new Map([...upTo(7), [9, block(9)] as const]), log);
			expect([demanded(dropped, 8).includes('row-5k'), demanded(dropped, 9).includes('row-5k')], `trips: ${records.length}`).toEqual([true, false]);
		}
	});

	it('every other test stays demanded once, where the block plan has it (rules out a move that takes the rest of its session or week with it)', () => {
		const input = at('2027-01-05', [trip()], upTo(6), [applied(at(today, [trip()], upTo(6)), nine)]);
		const all = weekNumbers.slice(6).flatMap((n) => demanded(input, n).filter((id) => !(id === 'row-5k' && n === 9)).map((id) => `${n} ${id}`));
		expect(all).toEqual(weekNumbers.slice(6).flatMap((n) => block(n).flatMap((s) => s.tests ?? []).filter((id) => id !== 'row-5k').map((id) => `${n} ${id}`)));
	});

	it('the row brings the rec center to week 9, and once written there the tick leaves it there (rules out demanding a rower at home, or asking to bring the session home every night)', () => {
		const log = [applied(at(today, [trip()], upTo(6)), nine)];
		const input = at('2027-01-05', [trip()], upTo(6), log);
		expect(withTestPlaces(input.calendar, weekWithMoves(input, 9), dayOf(9, 0), [])[dayOf(9, 1)]).toEqual(['home', 'rec']);
		expect(withTestPlaces(input.calendar, weekWithMoves(input, 10), dayOf(10, 0), [])[dayOf(10, 1)]).toEqual(['home', 'rec']);
		expect(withTestPlaces(input.calendar, weekWithMoves(input, 11), dayOf(11, 0), [])[dayOf(11, 1)]).toBeUndefined();
		const week9 = withRow(9);
		const later = at(dayOf(8, 5), [trip()], new Map([...upTo(7), [8, without(8, 'row-5k')] as const, [9, week9] as const]), log);
		expect(decideCalendar(later.calendar, week9, (n) => weekWithMoves(later, n), [trip()])[week9[3]!.date]).toContain('rec');
	});

	// why: these two reach week 8 before the second change, so no new outline can move the row again from where it came
	const inWeek8 = (records: AnyRecord[], log: DecisionRecord[]) => at(dayOf(8, 2), records, new Map([...upTo(7), [8, without(8, 'row-5k')] as const]), log);
	it('the row moved from week 8 to week 9, week 8 begun: a new trip in week 11 and its outline leave the row in week 9 (rules out a later outline that forgets a move it was not asked about)', () => {
		const eight = trip();
		const log = [applied(at(today, [eight], upTo(6)), nine)];
		expect(demanded(inWeek8([eight], log), 9)).toContain('row-5k');
		const records = [eight, wholeWeek(11, 'outdoor')];
		const second = applied(inWeek8(records, log));
		expect(demanded(inWeek8(records, [...log, second]), 9)).toContain('row-5k');
	});

	it('the row moved from week 8 to week 9 beside a trip in week 11, week 8 begun: the week 11 trip cancelled leaves the row in week 9 (rules out an expiry that sends a test back to a week already gone)', () => {
		const [eight, eleven] = [trip(), wholeWeek(11, 'outdoor')];
		const log = [applied(at(today, [eight, eleven], upTo(6)), nine)];
		expect(demanded(inWeek8([eight, eleven], log), 9)).toContain('row-5k');
		expect(demanded(inWeek8([eight], log), 9)).toContain('row-5k');
	});

	it('the row moved to week 9, then every day of week 9 set to home, which has no rower: the row is asked about again, since later weeks can hold it (rules out judging a week only by the tests the block plan gave it)', () => {
		const eight = trip();
		const log = [applied(at(today, [eight], upTo(6)), nine)];
		const d = decideOutline(at('2027-01-05', [eight, wholeWeek(9, 'home')], upTo(6), log));
		expect(d?.moves.filter((m) => m.id === 'row-5k').map((m) => m.weeks.includes(9) || m.weeks.length === 0)).toEqual([false]);
	});

	it('the row dropped: no week is asked for it, nothing is asked again and the outline stands; the trip cancelled ahead, week 8 is asked for it again (rules out null read as "still in week 8", or a drop that outlives its trip)', () => {
		const eight = trip();
		const d = decideOutline(at(today, [eight], upTo(6)))!;
		const log = [logged(d, today, { ...answerTo(d), tests: [{ id: 'row-5k', week: null }] })];
		const during = at('2027-01-05', [eight], upTo(6), log);
		expect(weekNumbers.slice(6).filter((n) => demanded(during, n).includes('row-5k'))).toEqual([]);
		expect(decideOutline(during)).toBeUndefined();
		expect(aheadSections(during, 7)).toContain('Intent for week 8.');
		const after = at('2027-01-05', [{ ...eight, revision: 2, deletedAt: '2027-01-04T18:00:00.000Z' }], upTo(6), log);
		expect(weekNumbers.slice(6).filter((n) => demanded(after, n).includes('row-5k'))).toEqual([8]);
	});
});

describe('claim 4: days set to home can strand a test that needs the rec center', () => {
	it.each([8, 10])('every day of week %i set to home: asked about, with those days as the cause; the outline then stands, and ends when they are cleared, or one is changed, ahead of time (rules out a loss with no cause, whose outline nothing can end)', (n) => {
		const today = dayOf(n - 2, 2);
		const later = dayOf(n - 2, 3);
		const homeDays = wholeWeek(n, 'home');
		const [id] = testWork.filter((t) => t.week === n && t.location === 'rec').map((t) => t.id);
		const input = at(today, [homeDays], upTo(n - 2));
		const d = decideOutline(input)!;
		expect(d.losses.map((l) => [l.week, l.tests, l.days])).toEqual([[n, [id], [0, 1, 2, 3, 4, 5].map((i) => ({ date: dayOf(n, i), where: 'home' }))]]);
		const log = [applied(input, (weeks) => weeks.find((w) => w > n)!)];
		const line = `Intent for week ${n}.`;
		const standing = at(later, [homeDays], upTo(n - 2), log);
		expect([aheadSections(standing, n - 1).includes(line), demanded(standing, n).includes(id!), decideOutline(standing)]).toEqual([true, false, undefined]);
		const cleared = at(later, [{ ...homeDays, revision: 2, deletedAt: `${today}T18:00:00.000Z` }], upTo(n - 2), log);
		expect([aheadSections(cleared, n - 1).includes(line), demanded(cleared, n).includes(id!), decideOutline(cleared)]).toEqual([false, true, undefined]);
		const changed = at(later, [homeDays, stay(dayOf(n, 2), dayOf(n, 2), 'hotel')], upTo(n - 2), log);
		expect([aheadSections(changed, n - 1).includes(line), decideOutline(changed)?.losses.map((l) => l.tests)]).toEqual([false, [[id]]]);
	});

	it('any free day set to home beside a trip that starts any week: the outline of the trip still stands, and nothing new is asked where no test needs the rec center (rules out an outline that ends, or is paid for again, because the athlete said a home day aloud)', () => {
		const wrong: string[] = [];
		let checked = 0;
		for (const n of weekNumbers.slice(1))
			for (const last of [2, 3, 4])
				for (let free = last + 1; free < 6; free++) {
					const trip = stay(dayOf(n, 0), dayOf(n, last), 'outdoor');
					const before = at(dayOf(n - 1, 0), [trip], upTo(n - 1));
					if (!decideOutline(before)) continue;
					checked++;
					const log = [applied(before)];
					const input = at(dayOf(n - 1, 1), [trip, stay(dayOf(n, free), dayOf(n, free), 'home')], upTo(n - 1), log);
					if (!aheadSections(input, n).includes(`Intent for week ${n}.`)) wrong.push(`week ${n}, away to day ${last}, home on day ${free}: gone`);
					if (!block(n).some((s) => s.location === 'rec') && decideOutline(input)) wrong.push(`week ${n}, away to day ${last}, home on day ${free}: asked again`);
				}
		expect(checked).toBeGreaterThan(20);
		expect(wrong).toEqual([]);
	});
});

describe('claim 5: what the coach may answer', () => {
	const input = () => at('2027-01-04', [theStay(), wholeWeek(8, 'outdoor')], upTo(6));
	const decision = decideOutline(input())!;
	const good = answerTo(decision, () => 9);
	const weeks = (...list: [number, string][]) => ({ ...good, weeks: list.map(([week, intent]) => ({ week, intent })) });
	const intent = (text: string) => weeks([7, text], [8, 'Run outside.']);

	it('weeks 7 and 8 are out of shape and the row may go to any unwritten week but its own, week 7 included for its free Friday (the case below; rules out offering a week already written)', () => {
		expect(decision.losses.map((l) => l.week)).toEqual([7, 8]);
		expect(decision.moves.map((m) => [m.id, m.from])).toEqual([['row-5k', 8]]);
		expect(decision.moves[0]!.weeks).toEqual([7, 9, 10, 11, 12, 13]);
	});

	it('Grace lost in week 9 and again in week 13 is two tests to move, and an answer that gives each a week of its own is accepted (rules out counting answers by test id, which refuses every answer there is)', () => {
		const twice = decideOutline(at('2027-01-19', [wholeWeek(9, 'outdoor'), wholeWeek(13, 'outdoor')], upTo(8)))!;
		const grace = twice.moves.filter((m) => m.id === 'grace');
		expect(grace.map((m) => m.from)).toEqual([9, 13]);
		const others = twice.moves.filter((m) => m.id !== 'grace').map((m) => ({ id: m.id, week: m.weeks[0]! }));
		const answers = grace[0]!.weeks.flatMap((a) => grace[1]!.weeks.filter((b) => b !== a).map((b) => ({ ...answerTo(twice), tests: [...others, { id: 'grace', week: a }, { id: 'grace', week: b }] })));
		expect(answers.length).toBeGreaterThan(0);
		expect(answers.map((answer) => outlineProblems(twice, answer)).filter((p) => p.length > 0).slice(0, 1)).toEqual([]);
		const moved = outlineFrom(twice, answers[0]!).tests.filter((t) => t.id === 'grace');
		expect([new Set(moved.map((t) => t.from)).size, new Set(moved.map((t) => t.to)).size]).toEqual([2, 2]);
		const oneDropped = [[null, 10], [10, null], [null, null]].map((picks) => ({ ...answerTo(twice), tests: [...others, ...picks.map((week) => ({ id: 'grace', week }))] }));
		expect(oneDropped.map((answer) => outlineProblems(twice, answer))).toEqual([[], [], []]);
		expect(oneDropped.map((answer) => outlineFrom(twice, answer).tests.filter((t) => t.id === 'grace').map((t) => t.to).toSorted())).toEqual([[10, null], [10, null], [null, null]]);
	});

	it('the question lists each test with the week it is from, the weeks open to it, and null (rules out an answer the coach is never told it may give)', () => {
		expect(outlineTask(input(), decision)).toContain('\nrow-5k (from week 8): week 7 or 9 or 10 or 11 or 12 or 13\n');
		expect(outlineTask(input(), decision).split('<tests_to_move>\n')[1]!.split('\n')[0]).toContain('null');
	});

	it.each<[string, OutlineAnswer]>([
		['every week out of shape, once', good],
		['another unwritten week too', { ...good, weeks: [...good.weeks, { week: 9, intent: 'Pick the lifts up again and hold the running steady.' }] }],
		['an intent of exactly 160 characters', intent('a'.repeat(160))],
		['the test dropped', { ...good, tests: [{ id: 'row-5k', week: null }] }]
	])('accepted: %s (rules out a check an honest answer fails)', (_what, answer) => {
		expect(outlineProblems(decision, answer)).toEqual([]);
	});

	it.each([
		'Take over the training max check from week 7 before cycle 3 starts.',
		'Takes the row 5k from week 8.',
		'Row 5k and 400 move here.',
		'Takes the 400 m test and the 10k.',
		'Takes the 2-mile bike and the 1-mile time trial.',
		'Takes Most Improved WOD #3 from week 10.',
		'Zone 2 running only.',
		'Keep the runs in zones 1 and 2.',
		'Weeks 8 to 10 stay easy.',
		'Weeks 8, 9 and 10 rebuild the squat.',
		'Hold the running steady in weeks 8 through 10.',
		...testWork.map((t) => t.id).filter((id, i, all) => all.indexOf(id) === i).map((id) => `Takes ${id} from week ${testWork.find((t) => t.id === id)!.week}.`)
	])('accepted in an intent: "%s" (rules out refusing a week, cycle or zone number, or a test by the name the plan or the question gives it, until the outline fails)', (text) => {
		expect(outlineProblems(decision, intent(text))).toEqual([]);
	});

	it.each<[string, OutlineAnswer]>([
		['a week already written', weeks([6, 'Prepare.'], [7, 'Run.'], [8, 'Run.'])],
		['a week outside the block', weeks([14, 'Rest.'], [7, 'Run.'], [8, 'Run.'])],
		['one week twice', weeks([7, 'Run.'], [7, 'Rest.'], [8, 'Run.'])],
		['a week out of shape with no intent', weeks([7, 'Run.'])],
		['161 characters', intent('a'.repeat(161))],
		['the test left out', { ...good, tests: [] }],
		['the test given two weeks', { ...good, tests: [{ id: 'row-5k', week: 9 }, { id: 'row-5k', week: 10 }] }],
		['the test given a week and dropped too', { ...good, tests: [{ id: 'row-5k', week: 9 }, { id: 'row-5k', week: null }] }],
		['the test left in its own week', { ...good, tests: [{ id: 'row-5k', week: 8 }] }],
		['the test in a week already written', { ...good, tests: [{ id: 'row-5k', week: 6 }] }],
		['a test nobody asked to move', { ...good, tests: [...good.tests, { id: 'grace', week: 10 }] }]
	])('refused: %s', (_what, answer) => {
		expect(outlineProblems(decision, answer)).not.toEqual([]);
	});

	it.each([
		['a load', 'Squat 225 lb before the trip.'],
		['a load', 'Squat 100 kg before the trip.'],
		['a load', 'Squat 225 pounds before the trip.'],
		['a percentage', 'Hold the squat at 85%.'],
		['a percentage', 'Hold the squat at 85 percent.'],
		['sets', 'Keep 3 sets of squats.'],
		['sets and reps', 'Squat 5x5 on Friday.'],
		['sets and reps', 'Squat 3 x 5 on Friday.'],
		['reps', 'Press for 5 reps.'],
		['a distance', 'Run 6 miles on Saturday.'],
		['a distance', 'Run 10 km on Saturday.'],
		['a distance', 'Repeat 400 m on the path.'],
		['a distance', 'Repeat 800 meters on the path.'],
		['minutes', 'Run easy for 40 minutes.'],
		['minutes', 'Run easy for 40 min.'],
		['minutes', 'Do a 90-minute run.'],
		['minutes', 'Add 10 easy minutes to each run.'],
		['minutes after a zone', 'Run easy in zone 2 for 45.'],
		['a distance', 'Run 3 easy miles.'],
		['a distance after a week', 'Easy running after week 7 and 3 easy miles on Sunday.'],
		['a load', 'Squat up to 225.'],
		['a load after a week', 'Build the squat from week 7 to 225.'],
		['a load after a cycle', 'Take the squat in cycle 3 to 315.'],
		['a time for a test', 'Row 5k in 20.']
	])('refused in an intent, %s: "%s" (rules out a filter that knows only some units, or takes any number after a week for a week, so the outline becomes a second copy of the sessions)', (_what, text) => {
		expect(outlineProblems(decision, intent(text))).not.toEqual([]);
	});

	const act = () => actOutline(decision, input(), [...blockPlan.values()].flat(), 'test/judge');
	const bad = { ...good, tests: [] };
	it('a refused answer is retried once, told why, and the second answer is applied with the cost of both (rules out throwing the first try away, or hiding its cost)', async () => {
		gateway.answers = [bad, good];
		const record = await act();
		expect(record).toMatchObject({ action: 'outline', outcome: 'applied', attempts: 2, fingerprint: decision.fingerprint, outline: { tests: [{ id: 'row-5k', from: 8, to: 9 }] } });
		expect(record.costUsd).toBeCloseTo(0.02);
		expect(gateway.messages[1]!.slice(gateway.messages[0]!.length)).toContain('row-5k');
	});

	it.each<[string, unknown]>([
		['breaks a rule', bad],
		['is not an outline at all', { sessions: [] }],
		['adds a field of its own', { ...good, notes: 'Squat heavy.' }],
		['is unreadable, by the model\'s fault', Object.assign(new Error('no JSON'), { modelFault: true, costUsd: 0.01 })]
	])('an answer that twice %s is logged as failed with the cost of both tries and no outline (rules out a third try, or accepting the last answer anyway)', async (_what, answer) => {
		gateway.answers = [answer, answer, good];
		const record = await act();
		expect(record).toMatchObject({ action: 'outline', outcome: 'failed', attempts: 2, fingerprint: decision.fingerprint });
		expect(record.costUsd).toBeCloseTo(0.02);
		expect(record.outline).toBeUndefined();
		expect(record.error).toBeTruthy();
	});
});

describe('claim 6: what a weekly write is told of the weeks ahead', () => {
	it.each(weekNumbers.slice(1))('the write of week %i is given the next four weeks, or as many as are left, and no other (rules out the week itself, a fifth, or week 14)', (n) => {
		const text = aheadSections(at(dayOf(n - 1, 4), [], upTo(n - 1)), n);
		const named = [...text.matchAll(/^Week (\d+)\b/gm)].map((m) => Number(m[1]));
		expect(named).toEqual([1, 2, 3, 4].map((i) => n + i).filter((w) => w <= 13));
	});
});
