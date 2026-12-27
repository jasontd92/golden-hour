import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays } from '#lib/domain/calendar.ts';
import { decide, type Decision, type Signal } from '#lib/domain/coach-decide.ts';
import { coachUpdates, type DecisionRecord } from '#lib/domain/coach-updates.ts';
import { optionsFor, type LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import type { TimeOffReason } from '#lib/domain/time-off.ts';
import { signalLines } from '#lib/features/coach/signal-lines.ts';
import { handledFingerprints } from './coach-tick.ts';
import { mergeRevision } from './head-coach.ts';

// why: what the athlete asked for is about nights, not one decision ("one trigger for the whole batch"), so these run night after night: decide, the log it leaves and what that log handles are the real ones, and only the judge is scripted. The weeks are the frozen block plan; every day off and trip is invented
const blockStart = '2026-11-30';
const weekNumbers = Array.from({ length: 13 }, (_, i) => i + 1);
const blockPlan = new Map(weekNumbers.map((n) => [n, PlanWeek.parse(JSON.parse(readFileSync(`e2e/fixtures/plan/week-${String(n).padStart(2, '0')}.json`, 'utf8')))]));
const mondayOf = (n: number) => addDays(blockStart, (n - 1) * 7);
const liftsOn = (s: PlanSession) => [...new Set(s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p.lift] : []))))];

let serial = 0;
const stamp = () => ({ id: `01a2a000-0000-7000-8000-${String(++serial).padStart(12, '0')}`, loggedAt: '2026-12-01T00:00:00.000Z', deviceId: 'fixture', revision: 1 });
const saved = (date: string) => ({ kind: 'session', sessionDate: date, ...stamp() }) as AnyRecord;
const off = (from: string, to = from, reason: TimeOffReason = 'unavailable') => ({ kind: 'timeOff', from, to, reason, ...stamp() }) as AnyRecord;

type Outcome = DecisionRecord['outcome'];
const signal = <K extends Signal['kind']>(d: Decision | undefined, kind: K) => d?.signals.find((s): s is Extract<Signal, { kind: K }> => s.kind === kind);
const missed = (ds: readonly Decision[]) => ds.flatMap((d) => signal(d, 'missedMainLift')?.days ?? []).map((d) => d.date);
const daysOff = (ds: readonly Decision[]) => ds.flatMap((d) => signal(d, 'timeOffAhead')?.days ?? []).map((d) => d.date);

class Athlete {
	weeks = new Map(blockPlan);
	records: AnyRecord[] = [];
	calendar: LocationCalendar = {};
	log: DecisionRecord[] = [];
	written: Set<number>;

	constructor(written: number[]) {
		this.written = new Set(written);
	}

	// why: every day before the first night is trained, so what a test raises is only what it says
	trainedUntil(today: string, except: string[] = []) {
		for (const s of [...this.weeks.values()].flat()) if (s.date < today && !except.includes(s.date)) this.records.push(saved(s.date));
		return this;
	}

	private isOff(date: string) {
		return this.records.some((r) => 'kind' in r && r.kind === 'timeOff' && r.from <= date && (r.to ?? date) >= date);
	}

	// why: a judge that answers does the least a valid answer must: no session on a day off, every session where the athlete will be
	protected answer(d: Decision) {
		const current = this.weeks.get(d.week)!;
		const from = d.action === 'rewrite-days' ? d.from : mondayOf(d.week);
		const days = current.filter((s) => s.date >= from && !this.isOff(s.date)).map((s) => ({ ...s, location: optionsFor(this.calendar, s.date)[0]! }));
		this.weeks.set(d.week, mergeRevision(current, days, from));
		this.written.add(d.week);
	}

	night(today: string, outcome: Outcome = 'applied'): Decision[] {
		const decisions = decide({ today, blockStart, plan: [...this.weeks.values()].flat(), coachWeeks: [...this.written], records: this.records, calendar: this.calendar, handled: handledFingerprints(this.log) });
		for (const d of decisions) {
			if (outcome === 'applied') this.answer(d);
			this.log.push({ at: `${today}T07:17:00.000Z`, today, fingerprint: d.fingerprint, action: d.action, week: d.week, ...(d.action === 'rewrite-days' ? { from: d.from } : {}), signals: d.signals, model: 'scripted', outcome, costUsd: 0, seconds: 0 });
		}
		return decisions;
	}

	nights(from: string, to: string, outcome: Outcome = 'applied') {
		const asked: { today: string; decisions: Decision[] }[] = [];
		for (let today = from; today <= to; today = addDays(today, 1)) {
			const decisions = this.night(today, outcome);
			if (decisions.length > 0) asked.push({ today, decisions });
		}
		return asked;
	}

	shown() {
		return coachUpdates(this.log, {}).map((u) => [u.today, u.action, u.week, u.outcome, u.retry]);
	}
}
const summary = (asked: { today: string; decisions: Decision[] }[]) => asked.map(({ today, decisions }) => [today, ...decisions.map((d) => `${d.action} ${d.week}`)]);

describe('claim 5: a batch of days off told at once costs one night', () => {
	it('five days off across two written weeks: one night, one question per week, and nothing more but the next regular write (rules out one run per day off, or the second week asked only once it starts)', () => {
		const a = new Athlete([3, 4]).trainedUntil('2026-12-17');
		a.records.push(off('2026-12-18', '2026-12-22'));
		expect(summary(a.nights('2026-12-17', '2026-12-31'))).toEqual([['2026-12-17', 'rewrite-days 3', 'rewrite-days 4'], ['2026-12-25', 'rewrite-week 5']]);
	});

	// why: one test for each day of week 3, 399 batches in all, so no test comes near the time limit on a slow runner
	it.each([0, 1, 2, 3, 4, 5, 6].map((i) => ({ told: addDays('2026-12-14', i), left: 13 - i })))('every batch of one to $left days inside weeks 3 and 4, told on $told, costs at most one night beside the regular write of week 5, and no day is named twice (rules out a day that slips to a later run, or is asked again once it has passed)', ({ told, left }) => {
		const wrong: string[] = [];
		let batches = 0;
		for (let from = told; from <= '2026-12-26'; from = addDays(from, 1)) {
			for (let to = from; to <= '2026-12-26'; to = addDays(to, 1)) {
				const a = new Athlete([3, 4]).trainedUntil(told);
				a.records.push(off(from, to));
				const asked = a.nights(told, '2026-12-27');
				const named = asked.flatMap(({ decisions }) => [...missed(decisions), ...daysOff(decisions)]);
				batches++;
				if (asked.filter(({ decisions }) => decisions.some((d) => d.action === 'rewrite-days')).length > 1 || new Set(named).size !== named.length) wrong.push(`told ${told}, ${from} to ${to}: ${JSON.stringify(summary(asked))} naming ${named}`);
			}
		}
		expect(batches).toBe((left * (left + 1)) / 2);
		expect(wrong.slice(0, 5)).toEqual([]);
	});

	it('days off in a week not yet written wait for its Friday write, go with it by date and reason, and raise no run after it (rules out a run for a week nobody has written, or a Monday that asks about them again)', () => {
		const a = new Athlete([3]).trainedUntil('2026-12-14');
		a.records.push(off('2026-12-21', '2026-12-22', 'travel'));
		for (const s of blockPlan.get(3)!) a.records.push(saved(s.date));
		const asked = a.nights('2026-12-14', '2026-12-24');
		expect(summary(asked)).toEqual([['2026-12-18', 'rewrite-week 4']]);
		expect(signal(asked[0]!.decisions[0], 'timeOffAhead')?.days).toEqual([{ date: '2026-12-21', reason: 'travel' }, { date: '2026-12-22', reason: 'travel' }]);
		for (const word of ['2026-12-21', '2026-12-22', 'traveling']) expect(asked[0]!.decisions[0]!.note).toContain(word);
	});
});

describe('claim 4: each thing is asked once, and two failed tries at it end the spending', () => {
	it('a missed lift answered once is never asked again, in its week or the next (rules out a rewrite every night while the day stays marked off)', () => {
		const a = new Athlete([3, 4]).trainedUntil('2026-12-16', ['2026-12-15']);
		a.records.push(off('2026-12-15'));
		expect(summary(a.nights('2026-12-16', '2026-12-28'))).toEqual([['2026-12-16', 'rewrite-days 3'], ['2026-12-25', 'rewrite-week 5']]);
	});

	it('asked ahead as time off and failed, then asked as a missed lift once the day has passed: two tries in all, not two of each (rules out counting a day off and the lift missed on it as two things)', () => {
		const a = new Athlete([3, 4]).trainedUntil('2026-12-15');
		a.records.push(off('2026-12-15'));
		const asked = a.nights('2026-12-15', '2026-12-20', 'failed');
		expect(asked.map((n) => n.today)).toEqual(['2026-12-15', '2026-12-16']);
		expect([daysOff(asked[0]!.decisions), missed(asked[1]!.decisions)]).toEqual([['2026-12-15'], ['2026-12-15']]);
	});

	it('a new day off after two failures is asked, with two tries of its own (rules out a stop that covers the whole week, or the spent day reviving with each new one)', () => {
		const a = new Athlete([3, 4]).trainedUntil('2026-12-15', ['2026-12-14']);
		a.records.push(off('2026-12-14'));
		expect(a.nights('2026-12-15', '2026-12-16', 'failed')).toHaveLength(2);
		expect(a.night('2026-12-17', 'failed')).toEqual([]);
		a.records.push(off('2026-12-19'));
		expect(a.nights('2026-12-17', '2026-12-20', 'failed').map((n) => n.today)).toEqual(['2026-12-17', '2026-12-18']);
	});

	it('a week\'s write that fails on Friday and Saturday stops; the lifts and days off that went with it are asked on Monday as a rewrite with two tries of their own (rules out a failed write that uses up their tries, marks them answered, or is itself tried a third time)', () => {
		const a = new Athlete([3]).trainedUntil('2026-12-18', ['2026-12-15']);
		a.records.push(off('2026-12-15'), off('2026-12-18', '2026-12-22'));
		const asked = a.nights('2026-12-18', '2026-12-24', 'failed');
		expect(summary(asked)).toEqual([
			['2026-12-18', 'rewrite-week 4'],
			['2026-12-19', 'rewrite-week 4'],
			['2026-12-21', 'rewrite-days 4'],
			['2026-12-22', 'rewrite-days 4']
		]);
		expect(missed(asked[0]!.decisions)).toEqual(['2026-12-15', '2026-12-18']);
		expect(missed(asked[2]!.decisions)).toEqual(['2026-12-15', '2026-12-18']);
		expect(daysOff(asked[2]!.decisions)).toEqual(['2026-12-21', '2026-12-22']);
	});

	it('the write keeps its two tries when a day off joins between them (rules out a count on the whole question, which a new day off would restart)', () => {
		const a = new Athlete([3]).trainedUntil('2026-12-18');
		for (const s of blockPlan.get(3)!) a.records.push(saved(s.date));
		a.night('2026-12-18', 'failed');
		a.records.push(off('2026-12-23'));
		expect(summary(a.nights('2026-12-19', '2026-12-20', 'failed'))).toEqual([['2026-12-19', 'rewrite-week 4']]);
	});
});

describe('claims 6 and 11: a trip is asked about by place, and each place has its own two tries', () => {
	const trip = (calendar: LocationCalendar) => Object.assign(new Athlete([3, 4]).trainedUntil('2026-12-15'), { calendar });
	const places = (ds: readonly Decision[]) => ds.flatMap((d) => { const s = signal(d, 'awayUnplanned'); return s ? s.dates.map((date, i) => `${date}=${s.places?.[i]}`) : []; });

	it('planned for, then moved to another place, then shortened, then cancelled: each is asked once, naming where the athlete will now be (rules out a trip settled by its dates alone)', () => {
		const a = trip({ '2026-12-17': 'globo', '2026-12-18': 'globo' });
		expect(places(a.night('2026-12-15'))).toEqual(['2026-12-17=globo', '2026-12-18=globo']);
		expect(a.night('2026-12-15')).toEqual([]);
		a.calendar = { '2026-12-17': 'rec', '2026-12-18': 'rec' };
		expect(places(a.night('2026-12-16'))).toEqual(['2026-12-17=rec', '2026-12-18=rec']);
		a.calendar = { '2026-12-17': 'rec' };
		expect(places(a.night('2026-12-16'))).toEqual(['2026-12-18=home']);
		a.calendar = {};
		expect(places(a.night('2026-12-16'))).toEqual(['2026-12-17=home']);
		expect(a.nights('2026-12-16', '2026-12-17')).toEqual([]);
	});

	it('changed and changed back to the first place is asked again (rules out a set of everything ever answered, where the first answer would hide it)', () => {
		const a = trip({ '2026-12-18': 'globo' });
		a.night('2026-12-15');
		a.calendar = { '2026-12-18': 'rec' };
		a.night('2026-12-16');
		a.calendar = { '2026-12-18': 'globo' };
		expect(places(a.night('2026-12-17'))).toEqual(['2026-12-18=globo']);
		a.calendar = { '2026-12-18': 'rec' };
		expect(places(a.night('2026-12-17'))).toEqual(['2026-12-18=rec']);
	});

	it('a trip that failed twice and is then changed gets two tries at the new place (rules out counting tries per day without the place)', () => {
		const a = trip({ '2026-12-19': 'globo' });
		expect(a.nights('2026-12-15', '2026-12-17', 'failed').map((n) => n.today)).toEqual(['2026-12-15', '2026-12-16']);
		a.calendar = { '2026-12-19': 'rec' };
		expect(a.nights('2026-12-17', '2026-12-19', 'failed').map((n) => n.today)).toEqual(['2026-12-17', '2026-12-18']);
	});

	it('a time-off day whose reason changes gets two tries too (rules out counting tries per day without the reason)', () => {
		const a = new Athlete([3, 4]).trainedUntil('2026-12-14');
		a.records.push(off('2026-12-18', '2026-12-18', 'travel'));
		expect(a.nights('2026-12-14', '2026-12-16', 'failed')).toHaveLength(2);
		a.records = [...a.records.slice(0, -1), off('2026-12-18', '2026-12-18', 'sick')];
		expect(a.nights('2026-12-16', '2026-12-18', 'failed').map((n) => n.today)).toEqual(['2026-12-16', '2026-12-17']);
	});

	it('an answer clears the count: a place that failed once before it was answered, asked again after a change and back, still has two tries (rules out failures added up over the whole log)', () => {
		const a = trip({ '2026-12-19': 'globo' });
		a.night('2026-12-15', 'failed');
		expect(a.night('2026-12-16')).toHaveLength(1);
		a.calendar = {};
		expect(a.night('2026-12-16')).toHaveLength(1);
		a.calendar = { '2026-12-19': 'globo' };
		expect(a.nights('2026-12-17', '2026-12-19', 'failed').map((n) => n.today)).toEqual(['2026-12-17', '2026-12-18']);
	});
});

describe('claim 8: the Coach screen after those nights', () => {
	it('a write that stopped, then a rewrite of that week that worked: only the rewrite is left (rules out "Stopped after two tries" standing beside the week that replaced it)', () => {
		const a = new Athlete([3]).trainedUntil('2026-12-18', ['2026-12-15']);
		a.records.push(off('2026-12-15'), off('2026-12-18', '2026-12-19'));
		a.nights('2026-12-18', '2026-12-20', 'failed');
		expect(a.shown()).toEqual([['2026-12-19', 'rewrite-week', 4, 'failed', 'stopped']]);
		a.night('2026-12-21');
		expect(a.shown()).toEqual([['2026-12-21', 'rewrite-days', 4, 'applied', undefined]]);
	});
});

describe('a trip next week, night after night', () => {
	const away = (from: string, to: string, place: 'globo' | 'rec' = 'globo'): LocationCalendar => Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => addDays('2026-12-21', i)).filter((date) => date >= from && date <= to).map((date) => [date, place]));
	const named = (ds: readonly Decision[]) => ds.flatMap((d) => signal(d, 'awayUnplanned')?.dates ?? []);

	it.each([0, 1, 2, 3, 4, 5, 6].map((i) => addDays('2026-12-14', i)))('told on %s, every stay inside week 4: written, it costs one rewrite that night naming each day once; unwritten, only the Friday write (rules out a wait for Monday, a second run on Monday, or a run beside the weekly write)', (told) => {
		const wrong: string[] = [];
		for (const written of [true, false])
			for (let from = '2026-12-21'; from <= '2026-12-26'; from = addDays(from, 1))
				for (let to = from; to <= '2026-12-26'; to = addDays(to, 1)) {
					const a = new Athlete(written ? [3, 4] : [3]).trainedUntil('2026-12-14');
					const before = a.nights('2026-12-14', addDays(told, -1));
					a.calendar = away(from, to);
					const asked = a.nights(told, '2026-12-26');
					const rewrites = asked.filter((x) => x.decisions.some((d) => d.action === 'rewrite-days'));
					// why: from Saturday on, the Friday write has made it a written week
					const due = written || told > '2026-12-18';
					const writes = [...before, ...asked].flatMap((x) => x.decisions).filter((d) => d.action === 'rewrite-week').map((d) => d.week);
					const ok =
						JSON.stringify(summary(rewrites)) === JSON.stringify(due ? [[told, 'rewrite-days 4']] : []) &&
						named(asked.flatMap((x) => x.decisions)).join() === (due ? Object.keys(a.calendar).join() : '') &&
						writes.join() === (written ? '5' : '4,5');
					if (!ok) wrong.push(`${written ? 'written' : 'unwritten'}, ${from} to ${to}: ${JSON.stringify(summary([...before, ...asked]))}`);
				}
		expect(wrong.slice(0, 5)).toEqual([]);
	});

	it('answered on Thursday, moved on Saturday, cancelled on Sunday: each is asked that night by place, and Monday asks nothing (rules out a trip settled by its dates)', () => {
		const a = new Athlete([3, 4]).trainedUntil('2026-12-17');
		const places = (today: string) => a.night(today).map((d) => [d.week, signal(d, 'awayUnplanned')?.places?.join()]);
		a.calendar = away('2026-12-22', '2026-12-23');
		expect(places('2026-12-17')).toEqual([[4, 'globo,globo']]);
		a.calendar = away('2026-12-22', '2026-12-23', 'rec');
		expect(places('2026-12-19')).toEqual([[4, 'rec,rec']]);
		a.calendar = {};
		expect(places('2026-12-20')).toEqual([[4, 'home,home']]);
		expect(a.nights('2026-12-20', '2026-12-24')).toEqual([]);
	});

	it('failing on Sunday and Monday it stops, and the same trip at another place gets two tries of its own (rules out a count that starts again when next week becomes this week)', () => {
		const a = new Athlete([3, 4]).trainedUntil('2026-12-20');
		a.calendar = away('2026-12-24', '2026-12-24');
		expect(a.nights('2026-12-20', '2026-12-22', 'failed').map((x) => x.today)).toEqual(['2026-12-20', '2026-12-21']);
		a.calendar = away('2026-12-24', '2026-12-24', 'rec');
		expect(a.nights('2026-12-22', '2026-12-24', 'failed').map((x) => x.today)).toEqual(['2026-12-22', '2026-12-23']);
	});
});

// why: this judge knows only what the question names and where the athlete will be, and trains on every day it was not told is off, so a day off left out of the question gets a session and is asked about again
class Told extends Athlete {
	protected override answer(d: Decision) {
		const current = this.weeks.get(d.week)!;
		const from = d.action === 'rewrite-days' ? d.from : mondayOf(d.week);
		const free = [0, 1, 2, 3, 4, 5].map((i) => addDays(mondayOf(d.week), i)).filter((date) => date >= from && !daysOff([d]).includes(date));
		this.weeks.set(d.week, mergeRevision(current, free.map((date) => ({ ...(current.find((s) => s.date === date) ?? current[0]!), date, location: optionsFor(this.calendar, date)[0]! })), from));
		this.written.add(d.week);
	}
}
const liftDays = (n: number) => blockPlan.get(n)!.filter((s) => liftsOn(s).length > 0).map((s) => s.date);

describe('a week\'s write names every day off in it, and a week off from Monday to Saturday is not written', () => {
	const reasons: TimeOffReason[] = ['sick', 'hurt', 'travel', 'other_activity', 'unavailable'];
	// why: one test for each week, so none comes near the time limit on a slow runner
	const written = weekNumbers.slice(1).flatMap((n) => [{ n, shape: 'as planned', rest: undefined }, { n, shape: 'with Wednesday a rest day', rest: 2 }]);
	it.each(written)('week $n $shape, every set of days off from Monday to Saturday: the Friday write names exactly those days with their reasons, and nothing more is asked until the next Friday; with all six off there is no write, and the lifts of that week go with the next one (rules out naming only days with a session, a Monday that asks again, or a write for a week with no day to train)', ({ n, rest }) => {
		const wrong: string[] = [];
		const days = [0, 1, 2, 3, 4, 5].map((i) => addDays(mondayOf(n), i));
		for (let set = 0; set < 64; set++) {
			const a = new Told(weekNumbers.filter((w) => w < n)).trainedUntil(mondayOf(n));
			if (rest !== undefined) a.weeks.set(n, a.weeks.get(n)!.filter((s) => s.date !== days[rest]));
			const chosen = days.flatMap((date, i) => ((set >> i) & 1 ? [{ date, reason: reasons[(i + n) % 5]! }] : []));
			for (const { date, reason } of chosen) a.records.push(off(date, date, reason));
			const lost = chosen.map((d) => d.date).filter((date) => liftDays(n).includes(date) && a.weeks.get(n)!.some((s) => s.date === date));
			const asked = a.nights(addDays(mondayOf(n), -3), days[5]!);
			const all = chosen.length === 6;
			const nextFriday = n < 13 ? [[days[4], `rewrite-week ${n + 1}`]] : [];
			const ok =
				JSON.stringify(summary(asked)) === JSON.stringify([...(all ? [] : [[addDays(mondayOf(n), -3), `rewrite-week ${n}`]]), ...nextFriday]) &&
				(all || JSON.stringify(signal(asked[0]!.decisions[0], 'timeOffAhead')?.days ?? []) === JSON.stringify(chosen)) &&
				(all || chosen.every(({ date }) => asked[0]!.decisions[0]!.note?.includes(date))) &&
				(n === 13 || JSON.stringify(missed(asked.at(-1)!.decisions)) === JSON.stringify(all ? lost : []));
			if (!ok) wrong.push(`week ${n}, off ${chosen.map((d) => d.date.slice(5)).join(' ')}: ${JSON.stringify(summary(asked))} naming ${daysOff(asked[0]?.decisions ?? [])}, missed ${missed(asked.at(-1)?.decisions ?? [])}`);
		}
		expect(wrong.slice(0, 5)).toEqual([]);
	});

	it('off from Tuesday of week 3 through all of week 4, back early on each day of week 4: that night, and no earlier, every lift missed in both weeks goes to the judge, once; week 5 is written on Friday (rules out lifts lost with the week that was not written, or asked while nobody can train)', () => {
		for (const back of ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']) {
			const a = new Told([3]).trainedUntil('2026-12-15');
			a.records.push(off('2026-12-15', '2026-12-26'));
			const away = a.nights('2026-12-15', addDays(back, -1));
			a.records = [...a.records.slice(0, -1), off('2026-12-15', addDays(back, -1))];
			const asked = a.nights(back, '2026-12-27');
			const lost = [...liftDays(3), ...liftDays(4)].filter((date) => date >= '2026-12-15' && date < back);
			const all = [...liftDays(3), ...liftDays(4)].filter((date) => date >= '2026-12-15');
			// why: on Saturday the Friday write has already taken them
			const onFriday = back === '2026-12-26';
			expect(summary(away), back).toEqual(onFriday ? [['2026-12-25', 'rewrite-week 5']] : []);
			expect(summary(asked), back).toEqual(onFriday ? [] : back === '2026-12-25' ? [[back, 'rewrite-days 4', 'rewrite-week 5']] : [[back, 'rewrite-days 4'], ['2026-12-25', 'rewrite-week 5']]);
			expect(missed([...away, ...asked].flatMap((x) => x.decisions)), back).toEqual(onFriday ? all : lost);
			if (!onFriday) expect(missed([asked[0]!.decisions[0]!]), back).toEqual(lost);
		}
	});

	it('sick with no end date from Thursday of week 3: no night asks anything until the athlete is back on Tuesday of week 5, and then the lifts of weeks 4 and 5 are named, not week 3\'s; week 6 is written that Friday (rules out a weekly write for someone who has not said when they return)', () => {
		const a = new Told([3]).trainedUntil('2026-12-17');
		const sick = { kind: 'timeOff', from: '2026-12-17', reason: 'sick', ...stamp() } as AnyRecord;
		a.records.push(sick);
		expect(a.nights('2026-12-17', '2026-12-28')).toEqual([]);
		a.records = [...a.records.filter((r) => r !== sick), off('2026-12-17', '2026-12-28', 'sick')];
		const asked = a.nights('2026-12-29', '2027-01-02');
		expect(summary(asked)).toEqual([['2026-12-29', 'rewrite-days 5'], ['2027-01-01', 'rewrite-week 6']]);
		expect(missed(asked[0]!.decisions)).toEqual([...liftDays(4), '2026-12-28']);
	});
});

describe('a trip cancelled or shortened: the judge and the Coach screen say home', () => {
	const told = (d: Decision | undefined, opening: string) => (d?.note ?? '').split('\n').filter((line) => line.startsWith(opening)).flatMap((line) => line.match(/\d{4}-\d\d-\d\d/g) ?? []);
	it('a stay planned for Thursday to Saturday, each day then kept, moved or back at home, in every mix: the days at home are told as home and drawn "Home again", the moved ones as away, both when there are both (rules out one sentence for the whole trip, or going by the first or last day)', () => {
		const days = ['2026-12-17', '2026-12-18', '2026-12-19'];
		const weekday = (date: string) => ['Thu', 'Fri', 'Sat'][days.indexOf(date)]!;
		const now = ['globo', 'rec', undefined] as const;
		for (const x of now) for (const y of now) for (const z of now) {
			const a = new Athlete([3, 4]).trainedUntil('2026-12-15');
			a.calendar = Object.fromEntries(days.map((date) => [date, 'globo']));
			expect(told(a.night('2026-12-15')[0], 'Away from home')).toEqual(days);
			const places = [x, y, z];
			a.calendar = Object.fromEntries(days.flatMap((date, i) => (places[i] ? [[date, places[i]]] : [])));
			const [d] = a.night('2026-12-16');
			const home = days.filter((_, i) => places[i] === undefined);
			const moved = days.filter((_, i) => places[i] === 'rec');
			const name = places.map((p) => p ?? 'home').join();
			expect(told(d, 'At home'), name).toEqual(home);
			expect(told(d, 'Away from home'), name).toEqual(moved);
			expect(signalLines(d?.signals ?? []).map((l) => [l.mark, l.label, l.days]), name).toEqual([...(moved.length > 0 ? [['away', 'Away', moved.map(weekday).join(', ')]] : []), ...(home.length > 0 ? [['away', 'Home again', home.map(weekday).join(', ')]] : [])]);
		}
	});
});

describe('a failed rewrite leaves the Coach screen when a week\'s write asks all of it again', () => {
	// why: asked on Wednesday and failed; then the rest of week 3 is marked off, so from Friday what it asked goes with the write of week 4
	const thenOffToSaturday = (wednesday: AnyRecord[]) => {
		const a = new Athlete([3]).trainedUntil('2026-12-16', ['2026-12-15']);
		a.records.push(off('2026-12-15'), ...wednesday);
		expect(summary([{ today: '2026-12-16', decisions: a.night('2026-12-16', 'failed') }])).toEqual([['2026-12-16', 'rewrite-days 3']]);
		a.records.push(off('2026-12-16', '2026-12-19'));
		expect(a.nights('2026-12-17', '2026-12-17', 'failed')).toEqual([]);
		return a;
	};

	it('the write of week 4 carries the lift and fails too: only the write is shown (rules out waiting for a success, or comparing a write by its week alone)', () => {
		const a = thenOffToSaturday([]);
		expect(missed(a.night('2026-12-18', 'failed'))).toEqual(['2026-12-15', '2026-12-18']);
		expect(a.shown()).toEqual([['2026-12-18', 'rewrite-week', 4, 'failed', 'tomorrow']]);
	});

	it('the rewrite had also asked about a Wednesday with no lift, which the write does not carry: both are shown (rules out clearing on any overlap)', () => {
		const a = thenOffToSaturday([off('2026-12-16')]);
		a.night('2026-12-18', 'failed');
		expect(a.shown()).toEqual([
			['2026-12-18', 'rewrite-week', 4, 'failed', 'tomorrow'],
			['2026-12-16', 'rewrite-days', 3, 'failed', 'tomorrow']
		]);
	});

	it('the tries stay as they were: after one failed rewrite and two failed writes, the Tuesday lift has one try left and the Friday lift two (rules out counting what goes with a write as a try of its own, or clearing the count with the entry)', () => {
		const a = thenOffToSaturday([]);
		const asked = a.nights('2026-12-18', '2026-12-24', 'failed');
		expect(summary(asked)).toEqual([['2026-12-18', 'rewrite-week 4'], ['2026-12-19', 'rewrite-week 4'], ['2026-12-21', 'rewrite-days 4'], ['2026-12-22', 'rewrite-days 4']]);
		expect(asked.map((x) => missed(x.decisions))).toEqual([['2026-12-15', '2026-12-18'], ['2026-12-15', '2026-12-18'], ['2026-12-15', '2026-12-18'], ['2026-12-18']]);
	});
});

// why: an independent statement of claims 1, 2, 3 and 9, checked against every shape a week can have: each day trained, off, blank or ahead, on every day of the week, with last week's lifts trained or off and next week written or not, free or partly or wholly off
type Next = 'unwritten' | 'unwritten, Mon and Tue off' | 'written' | 'written, Mon and Tue off' | 'written, all off';
const nexts: Next[] = ['unwritten', 'unwritten, Mon and Tue off', 'written', 'written, Mon and Tue off', 'written, all off'];
type Day = 'saved' | 'off' | 'blank' | 'planned';

interface Shape {
	n: number;
	today: string;
	state: ReadonlyMap<string, Day>;
	next: Next;
	lastWeek: 'saved' | 'off';
}
const shapes = function* (n: number): Generator<Shape> {
	for (let i = 0; i < 7; i++) {
		const today = addDays(mondayOf(n), i);
		let states: [string, Day][][] = [[]];
		for (const { date } of blockPlan.get(n)!) states = states.flatMap((prefix) => (date < today ? (['saved', 'off', 'blank'] as const) : (['planned', 'off'] as const)).map((s): [string, Day][] => [...prefix, [date, s]]));
		for (const state of states) for (const next of nexts) for (const lastWeek of ['saved', 'off'] as const) yield { n, today, state: new Map(state), next, lastWeek };
	}
};
const label = (s: Shape) => `week ${s.n} on ${s.today}, last week ${s.lastWeek}, next ${s.next}: ${[...s.state].map(([date, state]) => `${date.slice(5)} ${state}`).join(', ')}`;

function judge(s: Shape) {
	const monday = mondayOf(s.n);
	const sessions = (n: number) => blockPlan.get(n) ?? [];
	const state = new Map(s.state);
	for (const { date } of sessions(s.n - 1)) state.set(date, s.lastWeek);
	const nextOff = (date: string) => s.next === 'written, all off' || (s.next.endsWith('Mon and Tue off') && date <= addDays(monday, 8));
	for (const { date } of sessions(s.n + 1)) state.set(date, nextOff(date) ? 'off' : 'planned');
	const records = [...state].flatMap(([date, is]) => (is === 'saved' ? [saved(date)] : is === 'off' ? [off(date)] : []));
	if (s.next === 'written, all off') records.push(off(addDays(monday, 7), addDays(monday, 12)));
	const written = s.next.startsWith('written') ? weekNumbers : weekNumbers.filter((n) => n <= s.n);
	const ask = (handled: string[]) => decide({ today: s.today, blockStart, plan: [s.n - 1, s.n, s.n + 1].flatMap(sessions), coachWeeks: written, records, calendar: {}, handled });

	const ahead = (start: string) => [...state.keys()].filter((date) => date >= s.today && date >= start && date <= addDays(start, 6) && ['planned', 'off'].includes(state.get(date)!)).toSorted();
	const restDayOff = (date: string) => s.next === 'written, all off' && date >= addDays(monday, 7);
	const firstOpen = (start: string) => {
		const [from] = ahead(start);
		const free = from && [0, 1, 2, 3, 4, 5].map((n) => addDays(start, n)).some((date) => date >= from && (state.has(date) ? state.get(date) === 'planned' : !restDayOff(date)));
		return free ? from : undefined;
	};
	const thisWeek = firstOpen(monday);
	const nextWeek = s.n < 13 ? firstOpen(addDays(monday, 7)) : undefined;
	const writes = s.n < 13 && !s.next.startsWith('written') && s.today >= addDays(monday, 4);
	const lost = [...sessions(s.n - 1), ...sessions(s.n)].filter((day) => state.get(day.date) === 'off' && liftsOn(day).length > 0 && (day.date < s.today || !thisWeek)).map((day) => day.date);
	const goes = thisWeek ? s.n : s.next.startsWith('written') ? (nextWeek ? s.n + 1 : undefined) : writes ? s.n + 1 : undefined;
	const decisions = ask([]);
	return { decisions, again: ask(decisions.map((d) => d.fingerprint)), state, thisWeek, nextWeek, writes, expected: { week: goes, dates: goes && lost.length > 0 ? lost : [] } };
}

// why: the first and last weeks, a full week in between, and the two around the retest week, which has no main lift
describe.each([1, 3, 11, 12, 13])('claims 1, 2, 3 and 9, on every shape of week %i', (n) => {
	const results = [...shapes(n)].map((shape) => ({ shape, ...judge(shape) }));
	const failing = (wrong: (r: (typeof results)[number]) => boolean) => results.filter(wrong).map((r) => `${label(r.shape)} -> ${JSON.stringify(r.decisions.map((d) => d.fingerprint))}`).slice(0, 3);

	it('every main-lift day marked off is named once, for the first week with a day left to train, and no other day is called missed (rules out a lift dropped when its week closes, sent to both weeks, or a blank or lift-free day raised)', () => {
		expect(results.length).toBeGreaterThan(500);
		expect(failing((r) => JSON.stringify(missed(r.decisions)) !== JSON.stringify(r.expected.dates))).toEqual([]);
		expect(failing((r) => r.decisions.some((d) => missed([d]).length > 0 && d.week !== r.expected.week))).toEqual([]);
	});

	it('no blank day appears in a signal or a note (rules out telling the judge that a day the athlete has not logged was missed)', () => {
		expect(failing((r) => [...r.state].some(([date, state]) => state === 'blank' && JSON.stringify(r.decisions).includes(date)))).toEqual([]);
	});

	it('each week is asked about at most once, inside the block, from a day that is not past and with a day left to write on (rules out week 14, a rewrite that starts behind the athlete, or one with no valid answer)', () => {
		const monday = mondayOf(n);
		expect(
			failing((r) => {
				const weeks = r.decisions.map((d) => d.week);
				if (new Set(weeks).size !== weeks.length || weeks.some((w) => w > 13 || (w !== n && w !== n + 1))) return true;
				return r.decisions.some((d) => d.action === 'rewrite-days' && (d.from < r.shape.today || d.from !== (d.week === n ? r.thisWeek : r.nextWeek) || d.from < (d.week === n ? monday : addDays(monday, 7))));
			})
		).toEqual([]);
	});

	it('once answered, the same night asks nothing more (rules out a question whose own fingerprint does not settle it)', () => {
		expect(failing((r) => r.again.length > 0)).toEqual([]);
	});
});
