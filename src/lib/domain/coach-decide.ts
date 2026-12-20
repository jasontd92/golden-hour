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

export type Signal =
	| { kind: 'nextWeekUnwritten'; week: number }
	| { kind: 'awayUnplanned'; dates: string[] }
	| { kind: 'timeOffAhead'; days: { date: string; reason: TimeOffReason }[] }
	| { kind: 'missedMainLift'; days: { date: string; lifts: MovementId[] }[] };

export type Decision =
	| { action: 'rewrite-days'; week: number; from: string; signals: Signal[]; note: string; fingerprint: string }
	| { action: 'rewrite-week'; week: number; signals: Signal[]; fingerprint: string };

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
	const ahead = input.plan.filter((s) => s.date >= input.today && s.date <= addDays(monday, 6) && ['planned', 'off'].includes(state(s).kind));
	// why: a revision starts at the first of these days and the tick drops anything written before it, so an empty day earlier in the week is no use to the coach
	return ahead[0] && trainingDayLeft(input, monday, ahead[0].date) ? ahead : [];
};

export function signals(input: DecideInput): Signal[] {
	const { today, blockStart, plan, calendar } = input;
	const week = weekOf(blockStart, today);
	if (week < 1 || week > planWeeks) return [];
	const monday = addDays(blockStart, (week - 1) * 7);
	const thisWeek = plan.filter((s) => s.date >= monday && s.date <= addDays(monday, 6));
	const state = stateOf(input).of;
	const ahead = openAhead(input, monday);
	const found: Signal[] = [];

	const away = ahead.filter((s) => calendarProblems([s], calendar).length > 0).map((s) => s.date);
	if (away.length > 0) found.push({ kind: 'awayUnplanned', dates: away });

	const off = ahead.flatMap((s) => {
		const st = state(s);
		return st.kind === 'off' ? [{ date: s.date, reason: st.timeOff.reason }] : [];
	});
	if (off.length > 0) found.push({ kind: 'timeOffAhead', days: off });

	// why: a missed main-lift day breaks the lift order (Wendler); a missed day of anything else is just the record, and the week goes on
	const missed = thisWeek
		.filter((s) => s.date < today && state(s).kind === 'notLogged' && mainLifts(s).length > 0)
		.map((s) => ({ date: s.date, lifts: mainLifts(s) }));
	const stillToTrain = thisWeek.some((s) => s.date >= today && state(s).kind === 'planned');
	if (missed.length > 0 && stillToTrain) found.push({ kind: 'missedMainLift', days: missed });

	// why: the weekly floor; from Friday the coach writes next week, so the athlete sees it before Monday
	const friday = addDays(monday, 4);
	if (today >= friday && week < planWeeks && !input.coachWeeks.includes(week + 1)) found.push({ kind: 'nextWeekUnwritten', week: week + 1 });

	return found;
}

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
				case 'awayUnplanned':
					return [`Away from home on ${s.dates.join(', ')}; the plan does not fit where the athlete will be.`];
				case 'timeOffAhead':
					return [`Time off: ${s.days.map((d) => `${d.date} (${reasonWords[d.reason]})`).join(', ')}. No session on those days.`];
				case 'missedMainLift':
					return [`Missed, not logged: ${s.days.map((d) => `${d.date} (${d.lifts.join(', ')})`).join(', ')}.`];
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
			return `away:${s.dates.join(',')}`;
		case 'timeOffAhead':
			return `off:${s.days.map((d) => `${d.date}=${d.reason}`).join(',')}`;
		case 'missedMainLift':
			return `missed:${s.days.map((d) => d.date).join(',')}`;
	}
};

export const fingerprint = (action: Decision['action'], week: number, found: readonly Signal[]) =>
	`${action}|w${week}|${found.map(key).toSorted().join('|')}`;

// why: deterministic rules first; a fingerprint already handled is dropped, so a signal the coach has answered never triggers twice
export function decide(input: DecideInput): Decision[] {
	const found = signals(input);
	const week = weekOf(input.blockStart, input.today);
	const decisions: Decision[] = [];

	const forDays = found.filter((s) => s.kind !== 'nextWeekUnwritten');
	if (forDays.length > 0) {
		const from = openAhead(input, addDays(input.blockStart, (week - 1) * 7))[0]?.date;
		if (from) decisions.push({ action: 'rewrite-days', week, from, signals: forDays, note: changeNote(forDays), fingerprint: fingerprint('rewrite-days', week, forDays) });
	}

	const next = found.find((s) => s.kind === 'nextWeekUnwritten');
	if (next) decisions.push({ action: 'rewrite-week', week: next.week, signals: [next], fingerprint: fingerprint('rewrite-week', next.week, [next]) });

	return decisions.filter((d) => !input.handled.includes(d.fingerprint));
}
