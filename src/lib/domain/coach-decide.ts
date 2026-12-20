import { addDays } from './calendar.ts';
import { calendarProblems, type LocationCalendar } from './locations.ts';
import type { MovementId } from './movements.ts';
import type { PlanSession } from './plan.ts';
import { dayLog, isSessionRecord, isSetRecord, isTimeOffRecord } from './records.ts';
import type { AnyRecord } from './log.ts';
import { dayState, type TimeOffReason } from './time-off.ts';

// why: the coach is a controller; these signals are the gap between plan and record, computed for free on every tick, and decide() turns them into the cheapest response that closes it

export const planWeeks = 13;

export interface DecideInput {
	today: string;
	blockStart: string;
	plan: readonly PlanSession[];
	coachWeeks: readonly number[];
	records: readonly AnyRecord[];
	calendar: LocationCalendar;
	handled: readonly string[];
}

export interface MissedDay {
	date: string;
	lifts: MovementId[];
	reason?: TimeOffReason;
}

export type Signal =
	| { kind: 'nextWeekUnwritten'; week: number }
	| { kind: 'awayUnplanned'; dates: string[]; places?: string[] }
	| { kind: 'timeOffAhead'; days: { date: string; reason: TimeOffReason }[] }
	// why: decisions logged before 2026-12-20 could come from a day with nothing logged, which had no reason
	| { kind: 'missedMainLift'; days: MissedDay[] };

export type Decision =
	| { action: 'rewrite-days'; week: number; from: string; signals: Signal[]; note: string; fingerprint: string }
	| { action: 'rewrite-week'; week: number; signals: Signal[]; note?: string; fingerprint: string };

const dayMs = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / dayMs);

export const weekOf = (blockStart: string, date: string) => Math.floor(daysBetween(blockStart, date) / 7) + 1;

const mainLifts = (session: PlanSession): MovementId[] => [
	...new Set(session.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p.lift] : []))))
];

const stateOf = (input: DecideInput) => {
	const timeOff = input.records.filter(isTimeOffRecord);
	const logged = input.records.filter((r) => isSessionRecord(r) || isSetRecord(r));
	const on = (date: string, session: PlanSession | undefined) => dayState(date, session, dayLog(logged, date), timeOff, input.today);
	return { on, of: (s: PlanSession) => on(s.date, s) };
};

// why: a day with no session still counts, because the coach may move a lost lift or test onto it; once every day from the first one to revise to Saturday is off or trained there is nothing to rewrite, and a coach asked anyway must invent a session for a day off
const trainingDayLeft = (input: DecideInput, monday: string, from: string) => {
	const state = stateOf(input);
	return [0, 1, 2, 3, 4, 5]
		.map((n) => addDays(monday, n))
		.some((date) => date >= from && ['planned', 'rest'].includes(state.on(date, input.plan.find((s) => s.date === date)).kind));
};

const openAhead = (input: DecideInput, monday: string) => {
	const state = stateOf(input).of;
	const ahead = input.plan.filter((s) => s.date >= input.today && s.date >= monday && s.date <= addDays(monday, 6) && ['planned', 'off'].includes(state(s).kind));
	// why: a revision starts at the first of these days and the tick drops anything written before it, so an empty day earlier in the week is no use to the coach
	return ahead[0] && trainingDayLeft(input, monday, ahead[0].date) ? ahead : [];
};

// why: a day off and the lift missed on it are one fact about one day, so they share a key; telling it ahead and then living it is not news twice
const keyOf = (part: string): { id: string; value: string }[] => {
	const [kind, items] = part.split(':');
	if (!items || !['off', 'missed', 'away', 'next'].includes(kind ?? '')) return [];
	return items.split(',').map((item) => {
		const [name = '', value = ''] = item.split('=');
		return { id: `${kind === 'off' || kind === 'missed' ? 'out' : kind}:${name}`, value };
	});
};

// why: the things a question raised, each counted on its own, because what stands beside them changes from one night to the next; a text with none of them counts as itself. A week's write is one question whatever goes with it: when it fails, the missed lifts and days off beside it are still to be asked
export function itemsOf(print: string): string[] {
	const ids = print.split('|').flatMap((part) => keyOf(part).map((item) => `${item.id}=${item.value}`));
	const write = ids.filter((id) => id.startsWith('next:'));
	if (write.length > 0) return write;
	return ids.length > 0 ? ids : [print];
}

// why: a later try that raised all of an earlier one stands in for it, even when it went out with a week's write
export const raises = (later: string, earlier: string): boolean => {
	const all = new Set([...later.split('|').flatMap(keyOf).map((item) => `${item.id}=${item.value}`), ...itemsOf(later)]);
	return itemsOf(earlier).every((item) => all.has(item));
};

export interface Asked {
	fingerprint: string;
	outcome: 'applied' | 'failed';
}

// why: two failed tries at one thing end the spending on it, whatever else was asked with it. A day whose place or reason changed is a new thing, and an answer starts the count again
export function spentItems(log: readonly Asked[]): Set<string> {
	const failures = new Map<string, number>();
	for (const entry of log)
		for (const item of itemsOf(entry.fingerprint)) {
			if (entry.outcome === 'applied') failures.delete(item);
			else failures.set(item, (failures.get(item) ?? 0) + 1);
		}
	return new Set([...failures].filter(([, n]) => n >= 2).map(([item]) => item));
}

// why: the last answer about a day is the one that stands, so a trip changed and changed back is asked about again
const settledBy = (handled: readonly string[]) => new Map(handled.flatMap((print) => print.split('|').flatMap(keyOf)).map((item) => [item.id, item.value]));

// why: only a day the athlete marked off is known to be missed; a blank one may have been trained and not logged yet, and a rewrite would move a lift already done. The week before counts too, since a day is often marked late
function missedLifts(input: DecideInput, monday: string, settled: ReadonlyMap<string, string>): MissedDay[] {
	const state = stateOf(input).of;
	// why: with no day left to train this week, a lift day off still ahead is as lost as one behind, and waiting for it to pass would cost a second rewrite
	const until = openAhead(input, monday).length > 0 ? input.today : addDays(monday, 7);
	return [addDays(monday, -7), monday].flatMap((start) => {
		const week = input.plan.filter((s) => s.date >= start && s.date <= addDays(start, 6));
		const trained = (lift: MovementId, after: string) => week.some((s) => s.date > after && ['done', 'inProgress'].includes(state(s).kind) && mainLifts(s).includes(lift));
		return week
			.filter((s) => s.date < until && !settled.has(`out:${s.date}`))
			.flatMap((s) => {
				const day = state(s);
				const lifts = mainLifts(s).filter((lift) => !trained(lift, s.date));
				return day.kind === 'off' && lifts.length > 0 ? [{ date: s.date, lifts, reason: day.timeOff.reason }] : [];
			});
	});
}

const placeOn = (calendar: LocationCalendar, date: string) => [calendar[date] ?? 'home'].flat().join('+');

// why: everything the plan of one week does not yet fit, from the first day it can still change; the days already put to the coach stay in view, so a rewrite for something new still keeps them free
function daysSignals(input: DecideInput, ahead: readonly PlanSession[], current: boolean, missed: MissedDay[]): Signal[] {
	const state = stateOf(input).of;
	const found: Signal[] = [];
	const away = current ? ahead.filter((s) => calendarProblems([s], input.calendar).length > 0).map((s) => s.date) : [];
	if (away.length > 0) found.push({ kind: 'awayUnplanned', dates: away, places: away.map((date) => placeOn(input.calendar, date)) });
	const off = ahead.flatMap((s) => {
		const st = state(s);
		return st.kind === 'off' ? [{ date: s.date, reason: st.timeOff.reason }] : [];
	});
	if (off.length > 0) found.push({ kind: 'timeOffAhead', days: off });
	// why: a missed main-lift day breaks the lift order (Wendler); a missed day of anything else is just the record, and the week goes on
	if (missed.length > 0) found.push({ kind: 'missedMainLift', days: missed });
	return found;
}

// why: what the record raises on a day, whoever has already been asked about it
export const signals = (input: DecideInput): Signal[] => decide({ ...input, handled: [] }).flatMap((d) => d.signals);

const reasonWords: Record<TimeOffReason, string> = {
	sick: 'sick',
	hurt: 'hurt',
	travel: 'traveling',
	other_activity: 'doing something else',
	unavailable: 'unavailable'
};

export function changeNote(found: readonly Signal[]): string {
	return found
		.flatMap((s) => {
			switch (s.kind) {
				case 'awayUnplanned': {
					const home = s.dates.filter((_, i) => s.places?.[i] === 'home');
					const away = s.dates.filter((_, i) => s.places?.[i] !== 'home');
					return [
						...(away.length > 0 ? [`Away from home on ${away.join(', ')}; the plan does not fit where the athlete will be.`] : []),
						...(home.length > 0 ? [`At home on ${home.join(', ')}, where the plan still has the athlete away.`] : [])
					];
				}
				case 'timeOffAhead':
					return [`Time off: ${s.days.map((d) => `${d.date} (${reasonWords[d.reason]})`).join(', ')}. No session on those days.`];
				case 'missedMainLift':
					return [`Main lifts missed, the athlete marked the day off: ${s.days.map((d) => `${d.date} (${d.lifts.join(', ')}${d.reason ? `; ${reasonWords[d.reason]}` : ''})`).join(', ')}.`];
				case 'nextWeekUnwritten':
					return [];
			}
		})
		.join('\n');
}

const key = (s: Signal) => {
	switch (s.kind) {
		case 'nextWeekUnwritten':
			return `next:${s.week}`;
		case 'awayUnplanned':
			return `away:${s.dates.map((date, i) => (s.places?.[i] ? `${date}=${s.places[i]}` : date)).join(',')}`;
		case 'timeOffAhead':
			return `off:${s.days.map((d) => `${d.date}=${d.reason}`).join(',')}`;
		case 'missedMainLift':
			return `missed:${s.days.map((d) => (d.reason ? `${d.date}=${d.reason}` : d.date)).join(',')}`;
	}
};

export const fingerprint = (action: Decision['action'], week: number, found: readonly Signal[]) =>
	`${action}|w${week}|${found.map(key).toSorted().join('|')}`;

// why: a lift missed the week before may call for no change at all, and the coach must know that is allowed; only a week the coach wrote is sure to pass its checks unchanged
function daysNote(week: number, monday: string, found: readonly Signal[], written: boolean): string {
	const carried = found.some((s) => s.kind === 'missedMainLift' && s.days.some((d) => d.date < monday));
	if (!carried) return changeNote(found);
	return `${changeNote(found)}\nThe lifts missed in week ${week - 1} can no longer be made up there, and week ${week} was written before this was known. For those lifts, change week ${week} only as far as the method asks${written ? '; leaving it as it is is a valid answer' : ''}.`;
}

// why: deterministic rules first. One run answers everything logged since the last one: a question per written week, and nothing the coach has already been asked
export function decide(input: DecideInput): Decision[] {
	const { today, blockStart, coachWeeks } = input;
	const week = weekOf(blockStart, today);
	if (week < 1 || week > planWeeks) return [];
	const monday = addDays(blockStart, (week - 1) * 7);
	const settled = settledBy(input.handled);
	const news = (s: Signal) => keyOf(key(s)).some((item) => settled.get(item.id) !== item.value);
	const nextWritten = week < planWeeks && coachWeeks.includes(week + 1);
	const decisions: Decision[] = [];

	// why: missed lifts go to the first week with a day left to change
	let missed = missedLifts(input, monday, settled);
	for (const w of nextWritten ? [week, week + 1] : [week]) {
		const start = addDays(blockStart, (w - 1) * 7);
		const ahead = openAhead(input, start);
		const from = ahead[0]?.date;
		if (!from) continue;
		const found = daysSignals(input, ahead, w === week, missed);
		missed = [];
		if (found.some(news)) decisions.push({ action: 'rewrite-days', week: w, from, signals: found, note: daysNote(w, start, found, coachWeeks.includes(w)), fingerprint: fingerprint('rewrite-days', w, found) });
	}

	// why: the weekly floor; from Friday the coach writes next week, so the athlete sees it before Monday
	const next: Signal = { kind: 'nextWeekUnwritten', week: week + 1 };
	const nextMonday = addDays(monday, 7);
	// why: a week that is off from Monday to Saturday has nothing to write; the block plan stands until the athlete is back
	if (today >= addDays(monday, 4) && week < planWeeks && !nextWritten && news(next) && trainingDayLeft(input, nextMonday, nextMonday)) {
		const state = stateOf(input);
		const off = [0, 1, 2, 3, 4, 5]
			.map((n) => addDays(nextMonday, n))
			.flatMap((date) => {
				const day = state.on(date, input.plan.find((s) => s.date === date));
				return day.kind === 'off' ? [{ date, reason: day.timeOff.reason }] : [];
			});
		// why: the week being written answers every day off already set in it, a planned rest day included, or a session could land on one and Monday would ask again
		const carried: Signal[] = [...(off.length > 0 ? [{ kind: 'timeOffAhead' as const, days: off }] : []), ...(missed.length > 0 ? [{ kind: 'missedMainLift' as const, days: missed }] : [])];
		const found = [next, ...carried];
		decisions.push({ action: 'rewrite-week', week: week + 1, signals: found, ...(carried.length > 0 ? { note: changeNote(carried) } : {}), fingerprint: fingerprint('rewrite-week', week + 1, found) });
	}
	return decisions;
}
