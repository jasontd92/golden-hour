import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays } from './calendar.ts';
import { signals, type Signal } from './coach-decide.ts';
import { coachUpdates, dayChanges, doseDelta, doseOf, nextWeeklyWrite, stillMatters, updateTitle, type CoachUpdate, type DecisionRecord, type Dose, type WeekChange } from './coach-updates.ts';
import { LocationCalendar } from './locations.ts';
import { PlanWeek, type PlanSession } from './plan.ts';

// why: real data. The block plan's week 2 and the coach's rewrite of it from Tue 2026-12-08 (the awayUnplanned decision in scripts/coach-tick.spec.ts), as served on 2026-12-16
const frozen = 'scripts/fixtures/served-2026-12-16';
const read = (file: string) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
const planWeek2 = read(`${frozen}/plan/week-02.json`);
const coachWeek2 = read(`${frozen}/head-coach/weeks/week-02.json`);
const blockStart = '2026-11-30';
const on = (week: readonly PlanSession[], date: string) => week.find((s) => s.date === date)!;

const record = (over: Partial<DecisionRecord> = {}): DecisionRecord => ({
	at: '2026-12-08T15:00:00.000Z',
	today: '2026-12-08',
	fingerprint: 'fp',
	action: 'rewrite-days',
	week: 2,
	from: '2026-12-08',
	signals: [],
	model: 'test/model',
	outcome: 'applied',
	costUsd: 0,
	seconds: 0,
	...over
});

describe('dayChanges, on the real 2026-12-08 rewrite of week 2', () => {
	const changes = dayChanges(planWeek2, coachWeek2, '2026-12-08');

	it('lists Tue to Fri as replaced, each naming what it replaced, and the Long run Saturday as edited (rules out a diff by date that calls every day replaced, or one that drops same-title edits)', () => {
		expect(changes.map((c) => [c.date, c.kind])).toEqual([
			['2026-12-08', 'replaced'],
			['2026-12-09', 'replaced'],
			['2026-12-10', 'replaced'],
			['2026-12-11', 'replaced'],
			['2026-12-12', 'edited']
		]);
		expect(changes.map((c) => ('was' in c && c.was ? c.was.title : undefined))).toEqual(['Press + Handstand push-up max', '8 x 200', 'Easy run + Ring dip and L-sit max', 'Deadlift + Metcon', undefined]);
		expect(changes.map((c) => ('session' in c ? c.session.title : undefined))).toEqual(['Easy run + Trunk', '5 x 800 m', 'Press + Upper volume', 'Deadlift + Triplet', 'Long run']);
	});

	it('Monday, before the from date, is not listed though it differs (rules out ignoring from: a revision never touches a day behind the athlete)', () => {
		expect(dayChanges(planWeek2, coachWeek2, '').some((c) => c.date === '2026-12-07')).toBe(true);
		expect(changes.some((c) => c.date < '2026-12-08')).toBe(false);
	});
});

describe('dayChanges, kinds', () => {
	const tue = on(planWeek2, '2026-12-08');
	const wed = on(planWeek2, '2026-12-09');
	const thu = on(planWeek2, '2026-12-10');
	const at = (s: PlanSession, date: string): PlanSession => ({ ...s, date });

	it('a day that differs only in id and signedBy is not a change (rules out a raw JSON comparison)', () => {
		const resigned = planWeek2.map((s) => ({ ...s, id: `${s.id}-coach`, signedBy: [] }));
		expect(dayChanges(planWeek2, resigned)).toEqual([]);
	});

	it('identical weeks have no changes', () => {
		expect(dayChanges(coachWeek2, coachWeek2)).toEqual([]);
	});

	it('a session on a day that had none is new', () => {
		expect(dayChanges([tue], [tue, wed])).toEqual([{ date: '2026-12-09', kind: 'new', session: wed }]);
	});

	it('a day whose session went is dropped, keeping what was there', () => {
		expect(dayChanges([tue, wed], [tue])).toEqual([{ date: '2026-12-09', kind: 'dropped', was: wed }]);
	});

	it('a title that left Wednesday for Thursday is moved from Wednesday, and Wednesday is dropped (rules out reporting a move as one replaced and one dropped day, or as new)', () => {
		const out = dayChanges([wed, thu], [at(wed, '2026-12-10')]);
		expect(out).toEqual([
			{ date: '2026-12-09', kind: 'dropped', was: wed },
			{ date: '2026-12-10', kind: 'moved', session: at(wed, '2026-12-10'), movedFrom: '2026-12-09', was: thu }
		]);
	});

	it('a move onto an empty day has no was', () => {
		const out = dayChanges([wed], [at(wed, '2026-12-11')]);
		expect(out.find((c) => c.date === '2026-12-11')).toEqual({ date: '2026-12-11', kind: 'moved', session: at(wed, '2026-12-11'), movedFrom: '2026-12-09' });
	});

	it('a title copied to another day while it stays on its own is not a move (rules out matching titles without checking the source day lost it)', () => {
		const out = dayChanges([wed, thu], [wed, at(wed, '2026-12-10')]);
		expect(out).toEqual([{ date: '2026-12-10', kind: 'replaced', session: at(wed, '2026-12-10'), was: thu }]);
	});
});

describe('doseDelta: only the numbers that moved, each with its unit', () => {
	const dose: Dose = { sessions: 6, minutes: 300, hardSessions: 3, steadyRunMinutes: 60, runMiles: 4 };

	it('no movement, no parts (rules out a caption that lists every number)', () => {
		expect(doseDelta(dose, dose)).toEqual([]);
	});

	it('the DESIGN-SYSTEM example: one hard session and 25 minutes fewer reads "−1 hard", "−25 min" with a true minus sign', () => {
		expect(doseDelta(dose, { ...dose, hardSessions: 2, minutes: 275 })).toEqual(['−1 hard', '−25 min']);
	});

	it('increases carry a plus, a single session is singular and several plural', () => {
		expect(doseDelta(dose, { ...dose, sessions: 7 })).toEqual(['+1 session']);
		expect(doseDelta(dose, { ...dose, sessions: 4 })).toEqual(['−2 sessions']);
	});

	it('every moved number is listed with a unit, in the order sessions, hard, minutes, steady running, running in workouts', () => {
		const parts = doseDelta(dose, { sessions: 5, minutes: 330, hardSessions: 4, steadyRunMinutes: 45, runMiles: 5.5 });
		expect(parts).toHaveLength(5);
		expect(parts[0]).toBe('−1 session');
		expect(parts[1]).toBe('+1 hard');
		expect(parts[2]).toBe('+30 min');
		expect(parts[3]).toMatch(/^−15 min\b/);
		expect(parts[4]).toBe('+1.5 mi');
	});

	it('the real week 2 rewrite added 43 minutes (285 → 328) and kept 6 sessions, 3 of them hard, so neither shows', () => {
		const before = doseOf(planWeek2);
		const after = doseOf(coachWeek2);
		expect([before.minutes, after.minutes]).toEqual([285, 328]);
		const parts = doseDelta(before, after);
		expect(parts).toContain('+43 min');
		expect(parts.join(' ')).not.toMatch(/session|hard/);
		for (const part of parts) expect(part).toMatch(/^[+−]\d+(\.\d+)? (session|sessions|hard|min|mi)\b/);
	});
});

describe('updateTitle', () => {
	const update = (over: Partial<CoachUpdate>): CoachUpdate => ({ ...coachUpdates([record()], {})[0]!, ...over });
	const changed = (dates: string[]) => dates.map((date) => ({ date, kind: 'edited' as const, session: on(coachWeek2, date) }));

	it('an applied weekly write is "Wrote week N"; a failed one "Couldn\'t write week N"', () => {
		expect(updateTitle(update({ action: 'rewrite-week', week: 3, outcome: 'applied' }), blockStart)).toBe('Wrote week 3');
		expect(updateTitle(update({ action: 'rewrite-week', week: 3, outcome: 'failed' }), blockStart)).toBe("Couldn't write week 3");
	});

	it('an applied revision names the span of the days that changed, with an en dash: the real rewrite is "Rewrote Tue–Sat"', () => {
		const days = dayChanges(planWeek2, coachWeek2, '2026-12-08');
		expect(updateTitle(update({ days }), blockStart)).toBe('Rewrote Tue–Sat');
	});

	it('the span starts at the first changed day, not at from (rules out a title built from the decision\'s from date)', () => {
		expect(updateTitle(update({ from: '2026-12-08', days: changed(['2026-12-10', '2026-12-11']) }), blockStart)).toBe('Rewrote Thu–Fri');
	});

	it('one changed day is named alone', () => {
		expect(updateTitle(update({ days: changed(['2026-12-09']) }), blockStart)).toBe('Rewrote Wed');
	});

	it('a failed revision starts "Couldn\'t rewrite" and names its from day first', () => {
		expect(updateTitle(update({ outcome: 'failed', from: '2026-12-10', days: [] }), blockStart)).toMatch(/^Couldn't rewrite Thu\b/);
	});
});

describe('coachUpdates', () => {
	const change: WeekChange = { before: planWeek2, after: coachWeek2 };
	const away: Signal = { kind: 'awayUnplanned', dates: ['2026-12-08', '2026-12-09', '2026-12-10'] };

	it('newest first (rules out the log order, oldest first)', () => {
		const out = coachUpdates([record({ at: '2026-12-02T15:00:00.000Z', today: '2026-12-02', fingerprint: 'a', week: 1 }), record({ fingerprint: 'b' })], {});
		expect(out.map((u) => u.today)).toEqual(['2026-12-08', '2026-12-02']);
	});

	it('an applied decision carries the changed days from its change file, from its from date, and the week\'s numbers before and after', () => {
		const [update] = coachUpdates([record({ change: 'c1', signals: [away] })], { c1: change });
		expect(update!.days.map((d) => d.date)).toEqual(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
		expect(update!.dose).toEqual({ before: doseOf(planWeek2), after: doseOf(coachWeek2) });
		expect(update!.signals).toEqual([away]);
	});

	it('an applied decision logged before change files existed still shows, with no days and no numbers (rules out a crash on old log lines)', () => {
		const [update] = coachUpdates([record()], {});
		expect(update!.days).toEqual([]);
		expect(update!.dose).toBeUndefined();
	});

	it('a failure answered by a later record with the same fingerprint drops out; the answer stays (rules out a feed that tells the story twice)', () => {
		const out = coachUpdates([record({ today: '2026-12-07', at: '2026-12-07T15:00:00.000Z', outcome: 'failed' }), record({ change: 'c1' })], { c1: change });
		expect(out).toHaveLength(1);
		expect(out[0]!.outcome).toBe('applied');
	});

	// why: until 2026-12-20 only the same fingerprint cleared a failure, so "Couldn't write week 4" stood beside the week 4 that replaced it; the athlete asked for "failed runs [to] be cleaned up on the next successful one that replaces it, in effect"
	describe('claim 8: what clears a failed entry', () => {
		const failed = (over: Partial<DecisionRecord> = {}) => record({ outcome: 'failed', fingerprint: 'rewrite-days|w2|off:2026-12-11=sick', ...over });
		const shown = (...records: DecisionRecord[]) => coachUpdates(records, {}).filter((u) => u.outcome === 'failed').map((u) => [u.today, u.retry]);
		const success = (over: Partial<DecisionRecord>) => record({ fingerprint: 'rewrite-days|w2|off:2026-12-12=travel', today: '2026-12-09', at: '2026-12-09T07:17:00.000Z', ...over });

		const outline = (over: Partial<DecisionRecord>) => success({ action: 'outline', from: undefined, fingerprint: `outline|shape:${over.week}=2027-01-11@outdoor`, outline: { causes: [], weeks: [{ week: 9, intent: 'x' }], tests: [] }, ...over });
		const weekly = (week: number, today = '2026-12-09') => success({ action: 'rewrite-week', from: undefined, week, today, fingerprint: `rewrite-week|w${week}|next:${week}` });

		it('a later night\'s success for its own week clears it, whatever it was for (rules out clearing only on the same question)', () => {
			expect(shown(failed(), success({ week: 2 }))).toEqual([]);
		});

		// why: until outlines came to the screens a later week cleared it too, so on a Friday the next week's write hid a change to this week that was never made
		it('a later week written after it does not clear it: it matters while its own week lasts, and no longer (rules out the next week\'s write hiding a change this week still needs, or one that stands for good)', () => {
			expect(shown(failed(), weekly(3))).toEqual([['2026-12-08', 'tomorrow']]);
			const update = coachUpdates([failed(), weekly(3)], {}).find((u) => u.outcome === 'failed')!;
			expect(['2026-12-09', '2026-12-13', '2026-12-14'].map((today) => stillMatters(update, blockStart, today))).toEqual([true, true, false]);
		});

		it('one that only an earlier week, a later failure or an outline came after stays for good (rules out letting any later line count as moving on)', () => {
			for (const next of [[], [success({ week: 1 })], [success({ week: 3, outcome: 'failed' })], [outline({ week: 9 })]]) {
				const update = coachUpdates([failed(), ...next], {}).find((u) => u.today === '2026-12-08')!;
				expect(stillMatters(update, blockStart, '2027-02-01')).toBe(true);
			}
		});

		it('an outline never clears a failed week, its own or another (rules out counting a decision that changed no session)', () => {
			for (const week of [2, 3]) expect(shown(failed(), outline({ week }))).toEqual([['2026-12-08', 'tomorrow']]);
		});

		it('a failed outline is answered by a later outline, whatever it is about, or by its week being written; not by another week, nor by an outline that fails too (rules out a failed outline standing beside the one that worked, or beside its written week)', () => {
			const lost = outline({ week: 7, today: '2026-12-26', outcome: 'failed', outline: undefined });
			const left = (next: DecisionRecord) => shown(lost, next).map(([today]) => today);
			for (const week of [7, 9]) expect(left(outline({ week, today: '2026-12-27' }))).toEqual([]);
			expect(left(weekly(7, '2027-01-08'))).toEqual([]);
			for (const week of [6, 8]) expect(left(weekly(week, '2027-01-08'))).toEqual(['2026-12-26']);
			expect(left(outline({ week: 9, today: '2026-12-27', outcome: 'failed', outline: undefined }))).toEqual(['2026-12-27', '2026-12-26']);
		});

		it('a later success for an earlier week does not: the failed week still stands as it was (rules out any success clearing every failure)', () => {
			expect(shown(failed({ action: 'rewrite-week', week: 3, fingerprint: 'rewrite-week|w3|next:3' }), success({ week: 2 }))).toEqual([['2026-12-08', 'tomorrow']]);
		});

		it('a success for something else the same night does not, logged after it or before it (rules out comparing the order of the log, where that night\'s other decision hides the failure at once)', () => {
			const same = success({ today: '2026-12-08', week: 3 });
			expect(shown(failed(), same)).toEqual([['2026-12-08', 'tomorrow']]);
			expect(shown(same, failed())).toEqual([['2026-12-08', 'tomorrow']]);
		});

		it('a later failure for something else does not (rules out treating any later try as a replacement)', () => {
			expect(shown(failed(), success({ outcome: 'failed' }))).toEqual([['2026-12-09', 'tomorrow'], ['2026-12-08', 'tomorrow']]);
		});

		it('a later try at the same day clears it though more was asked with it, or the day has passed and is now a missed lift; a try at only part of it does not (rules out comparing whole fingerprints, or clearing on any overlap)', () => {
			const again = (fingerprint: string) => shown(failed({ fingerprint: 'rewrite-days|w2|off:2026-12-08=sick,2026-12-11=sick' }), failed({ fingerprint, today: '2026-12-09' })).map(([today]) => today);
			expect(again('rewrite-days|w2|off:2026-12-08=sick,2026-12-11=sick,2026-12-12=sick')).toEqual(['2026-12-09']);
			expect(again('rewrite-days|w2|missed:2026-12-08=sick|off:2026-12-11=sick')).toEqual(['2026-12-09']);
			expect(again('rewrite-days|w2|off:2026-12-11=sick')).toEqual(['2026-12-09', '2026-12-08']);
		});

		it('a later failed weekly write clears a rewrite only when it carries every day the rewrite asked about, for the same reason; a failed write is cleared by another try at the same week, not by a rewrite of the days it carried (rules out clearing on an unrelated write, on a day whose reason changed, or on what went beside the write)', () => {
			const rewrite = failed({ fingerprint: 'rewrite-days|w2|missed:2026-12-08=sick|off:2026-12-11=sick' });
			const write = (carried: string, week = 3) => failed({ action: 'rewrite-week', week, today: '2026-12-11', fingerprint: `rewrite-week|w${week}|${carried}next:${week}` });
			const left = (...log: DecisionRecord[]) => shown(...log).map(([today]) => today);
			expect(left(rewrite, write('missed:2026-12-08=sick,2026-12-11=sick|'))).toEqual(['2026-12-11']);
			for (const carried of ['', 'missed:2026-12-08=sick|', 'missed:2026-12-08=sick,2026-12-11=hurt|', 'missed:2026-12-07=sick|']) expect(left(rewrite, write(carried)), carried).toEqual(['2026-12-11', '2026-12-08']);
			const monday = failed({ week: 3, today: '2026-12-14', fingerprint: 'rewrite-days|w3|missed:2026-12-08=sick' });
			expect(left(write('missed:2026-12-08=sick|'), monday)).toEqual(['2026-12-14', '2026-12-11']);
			expect(left(write('missed:2026-12-08=sick|'), { ...write(''), today: '2026-12-12' })).toEqual(['2026-12-12']);
			expect(left(write(''), { ...write('', 4), today: '2026-12-18' })).toEqual(['2026-12-18', '2026-12-11']);
		});

		it('it says it stopped only when everything it asked has failed twice, as the tick counts it (rules out a screen that says "stopped" while tomorrow\'s run will ask again, or the other way round)', () => {
			const one = failed({ fingerprint: 'rewrite-days|w2|missed:2026-12-07=sick' });
			const two = failed({ fingerprint: 'rewrite-days|w2|missed:2026-12-07=sick|off:2026-12-11=sick', today: '2026-12-09' });
			expect(shown(one, two)).toEqual([['2026-12-09', 'tomorrow']]);
			expect(shown(one, two, { ...two, today: '2026-12-10' })).toEqual([['2026-12-10', 'stopped']]);
		});
	});

	it('an open first failure retries tomorrow; after its second failure it is stopped, shown once (rules out a global failure count, or showing both failures)', () => {
		const first = record({ fingerprint: 'w', action: 'rewrite-week', week: 3, outcome: 'failed', today: '2026-12-11', at: '2026-12-11T15:00:00.000Z' });
		const other = record({ fingerprint: 'z', outcome: 'failed', today: '2026-12-10', at: '2026-12-10T15:00:00.000Z' });
		expect(coachUpdates([other, first], {}).map((u) => [u.action, u.retry])).toEqual([
			['rewrite-week', 'tomorrow'],
			['rewrite-days', 'tomorrow']
		]);
		const second = { ...first, today: '2026-12-12', at: '2026-12-12T15:00:00.000Z' };
		const out = coachUpdates([other, first, second], {});
		expect(out.map((u) => [u.action, u.today, u.retry])).toEqual([
			['rewrite-week', '2026-12-12', 'stopped'],
			['rewrite-days', '2026-12-10', 'tomorrow']
		]);
	});

	it('the weekly nextWeekUnwritten signal is never shown; what the record raised is (rules out marking the default weekly write)', () => {
		const weekly = record({ action: 'rewrite-week', week: 3, signals: [{ kind: 'nextWeekUnwritten', week: 3 }, away] });
		expect(coachUpdates([weekly], {})[0]!.signals).toEqual([away]);
	});

	it('two updates of the same day, action and week get distinct ids (rules out a same-day repeat overwriting the first in the feed or its URL)', () => {
		const out = coachUpdates([record({ fingerprint: 'a' }), record({ fingerprint: 'b', at: '2026-12-08T16:00:00.000Z' })], {});
		expect(new Set(out.map((u) => u.id)).size).toBe(2);
	});
});

describe('nextWeeklyWrite', () => {
	it('Tue 2026-12-15 (week 3), weeks written up to 2: week 4, on Friday 12-18', () => {
		expect(nextWeeklyWrite('2026-12-15', blockStart, [2])).toEqual({ week: 4, date: '2026-12-18' });
	});

	it('on the Friday itself it is due today', () => {
		expect(nextWeeklyWrite('2026-12-18', blockStart, [2])).toEqual({ week: 4, date: '2026-12-18' });
	});

	it('a missed Friday is due today, not last Friday (rules out a date in the past)', () => {
		expect(nextWeeklyWrite('2026-12-19', blockStart, [2])).toEqual({ week: 4, date: '2026-12-19' });
	});

	it('a week the coach already wrote is skipped to the next Friday (rules out ignoring coachWeeks)', () => {
		expect(nextWeeklyWrite('2026-12-15', blockStart, [2, 4])).toEqual({ week: 5, date: '2026-12-25' });
	});

	it('before the block, week 2 is written on Friday of week 1', () => {
		expect(nextWeeklyWrite('2026-11-20', blockStart, [])).toEqual({ week: 2, date: '2026-12-04' });
	});

	it('in week 13 nothing is left to write', () => {
		expect(nextWeeklyWrite(addDays(blockStart, 12 * 7 + 1), blockStart, [])).toBeUndefined();
	});

	// why: the screen promises what the tick will do, so it must agree with decide's own floor, the code that actually acts
	it('agrees with the tick: on every day of the block, decide raises nextWeekUnwritten exactly when nextWeeklyWrite says the write is due today (rules out a date the tick never acts on)', () => {
		const calendar = LocationCalendar.parse(JSON.parse(readFileSync('scripts/fixtures/coach-tick/locations.json', 'utf8')));
		for (const coachWeeks of [[], [2], [2, 4]]) {
			for (let i = 0; i < 13 * 7; i++) {
				const today = addDays(blockStart, i);
				const due = signals({ today, blockStart, plan: [], coachWeeks, records: [], calendar, handled: [] }).find((s) => s.kind === 'nextWeekUnwritten');
				const next = nextWeeklyWrite(today, blockStart, coachWeeks);
				expect(next?.date === today ? next.week : undefined, `${today} with weeks ${coachWeeks.join(',')} written`).toBe(due?.kind === 'nextWeekUnwritten' ? due.week : undefined);
			}
		}
	});
});
