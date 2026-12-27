import { addDays, weekdayShort } from './calendar.ts';
import { itemsOf, planWeeks, raises, spentItems, weekOf, type Decision, type Signal } from './coach-decide.ts';
import { weekDose, type WeekDose } from './dose.ts';
import type { PlanSession } from './plan.ts';

// why: the athlete sees each coach decision as an update: what it saw from their record, and exactly what it changed, computed from the week before and after, never from model prose

// why: the coach's decision about unwritten weeks. causes ties it to the trips and days off it answers, so it stops applying when they change
export interface OutlineCause {
	week: number;
	cause: string;
}

export interface Outline {
	causes: OutlineCause[];
	weeks: { week: number; intent: string }[];
	// why: lostIn is the week whose trip caused the move, so the move lapses with that trip alone; to is null for a test dropped
	tests: { id: string; from: number; lostIn: number; to: number | null }[];
}

export interface DecisionRecord {
	at: string;
	today: string;
	fingerprint: string;
	action: Decision['action'] | 'outline' | 'outline-ended';
	outline?: Outline;
	// why: the trips and days off changed before their week, so what an earlier outline decided about them is over
	ended?: OutlineCause[];
	week: number;
	from?: string;
	signals: Decision['signals'];
	model: string;
	outcome: 'applied' | 'failed';
	costUsd: number;
	seconds: number;
	attempts?: number;
	error?: string;
	dose?: WeekDose;
	serviceTier?: string;
	recordDays?: number;
	// why: planned tests the week could not hold where the athlete will be; nothing else records that a benchmark was lost
	testsLeftOut?: string[];
	// why: names the file under head-coach/changes that keeps the week before and after, since the live week is overwritten by the next decision
	change?: string;
}

export interface WeekChange {
	before: PlanSession[];
	after: PlanSession[];
}

export type DayChange =
	| { date: string; kind: 'new'; session: PlanSession }
	| { date: string; kind: 'replaced'; session: PlanSession; was: PlanSession }
	| { date: string; kind: 'edited'; session: PlanSession }
	| { date: string; kind: 'moved'; session: PlanSession; movedFrom: string; was?: PlanSession }
	| { date: string; kind: 'dropped'; was: PlanSession };

export interface Dose {
	sessions: number;
	minutes: number;
	hardSessions: number;
	steadyRunMinutes: number;
	runMiles: number;
}

export type Retry = 'tomorrow' | 'stopped';

export interface CoachUpdate {
	id: string;
	at: string;
	today: string;
	action: Decision['action'];
	week: number;
	from?: string;
	outcome: 'applied' | 'failed';
	retry?: Retry;
	signals: Signal[];
	days: DayChange[];
	dose?: { before: Dose; after: Dose };
	model: string;
	costUsd: number;
	attempts?: number;
}

export const changeId = (today: string, action: Decision['action'], week: number) => `${today}-w${String(week).padStart(2, '0')}-${action === 'rewrite-week' ? 'week' : 'days'}`;

// why: the id and the coach's sign-off are bookkeeping; any other difference is a change the athlete would train differently for
const content = (s: PlanSession) => {
	const { id: _id, signedBy: _signed, ...rest } = s;
	return JSON.stringify(rest);
};

export function dayChanges(before: readonly PlanSession[], after: readonly PlanSession[], from = ''): DayChange[] {
	const was = new Map(before.filter((s) => s.date >= from).map((s) => [s.date, s]));
	const now = new Map(after.filter((s) => s.date >= from).map((s) => [s.date, s]));
	const dates = [...new Set([...was.keys(), ...now.keys()])].sort();
	// why: a session whose title left one day and arrived on another was moved, not dropped and invented
	const movedFrom = (session: PlanSession) =>
		dates.find((d) => d !== session.date && was.get(d)?.title === session.title && now.get(d)?.title !== session.title);
	return dates.flatMap((date): DayChange[] => {
		const old = was.get(date);
		const session = now.get(date);
		if (session && old && content(session) === content(old)) return [];
		if (session && old?.title === session.title) return [{ date, kind: 'edited', session }];
		const source = session && movedFrom(session);
		if (session && source) return [{ date, kind: 'moved', session, movedFrom: source, ...(old ? { was: old } : {}) }];
		if (session && old) return [{ date, kind: 'replaced', session, was: old }];
		if (session) return [{ date, kind: 'new', session }];
		return old ? [{ date, kind: 'dropped', was: old }] : [];
	});
}

export function doseOf(sessions: PlanSession[]): Dose {
	const { sessions: count, minutes, hardSessions, steadyRunMinutes, runMiles } = weekDose(sessions);
	return { sessions: count, minutes, hardSessions, steadyRunMinutes, runMiles };
}

const signed = (n: number, unit: string) => `${n > 0 ? '+' : '−'}${Math.abs(Math.round(n * 10) / 10)} ${unit}`;

// why: only the numbers that moved, in the order an athlete weighs them: sessions, hard sessions, minutes, steady running, running in workouts
export function doseDelta(before: Dose, after: Dose): string[] {
	const parts: string[] = [];
	const sessions = after.sessions - before.sessions;
	if (sessions !== 0) parts.push(signed(sessions, Math.abs(sessions) === 1 ? 'session' : 'sessions'));
	if (after.hardSessions !== before.hardSessions) parts.push(signed(after.hardSessions - before.hardSessions, 'hard'));
	if (after.minutes !== before.minutes) parts.push(signed(after.minutes - before.minutes, 'min'));
	if (after.steadyRunMinutes !== before.steadyRunMinutes) parts.push(signed(after.steadyRunMinutes - before.steadyRunMinutes, 'min steady run'));
	const miles = Math.round((after.runMiles - before.runMiles) * 10) / 10;
	if (miles !== 0) parts.push(signed(miles, 'mi'));
	return parts;
}

const saturdayOf = (blockStart: string, week: number) => addDays(blockStart, (week - 1) * 7 + 5);

const span = (first: string, last: string) => (first === last ? weekdayShort(first) : `${weekdayShort(first)}–${weekdayShort(last)}`);

export function updateTitle(update: CoachUpdate, blockStart: string): string {
	if (update.action === 'rewrite-week') return update.outcome === 'applied' ? `Wrote week ${update.week}` : `Couldn't write week ${update.week}`;
	const from = update.from ?? update.today;
	if (update.outcome === 'failed') return `Couldn't rewrite ${span(from, saturdayOf(blockStart, update.week))}`;
	const changed = update.days.map((d) => d.date);
	if (changed.length === 0) return `Kept ${span(from, saturdayOf(blockStart, update.week))} as planned`;
	return `Rewrote ${span(changed[0] ?? from, changed.at(-1) ?? from)}`;
}

// why: a failure is told by what replaced it: a later try at the same things, or a later night's change to that week or one after it. Only an open failure stays in the feed, saying whether the tick will try again
type WeekDecision = DecisionRecord & { action: Decision['action'] };

export function coachUpdates(log: readonly DecisionRecord[], changes: Readonly<Record<string, WeekChange>>): CoachUpdate[] {
	// why: an outline changes no session, and one that succeeds must not clear a failed week from the feed
	const records = log.filter((r): r is WeekDecision => r.action !== 'outline' && r.action !== 'outline-ended');
	const ids = new Map<string, number>();
	const updates = records.flatMap((r, i): CoachUpdate[] => {
		const base = changeId(r.today, r.action, r.week);
		const seen = ids.get(base) ?? 0;
		ids.set(base, seen + 1);
		const id = seen === 0 ? base : `${base}-${seen + 1}`;
		const later = records.slice(i + 1).some((next) => raises(next.fingerprint, r.fingerprint) || (next.outcome === 'applied' && next.today > r.today && next.week >= r.week));
		if (r.outcome === 'failed' && later) return [];
		const spent = spentItems(records.slice(0, i + 1));
		const change = r.change ? changes[r.change] : undefined;
		return [
			{
				id,
				at: r.at,
				today: r.today,
				action: r.action,
				week: r.week,
				...(r.from ? { from: r.from } : {}),
				outcome: r.outcome,
				...(r.outcome === 'failed' ? { retry: itemsOf(r.fingerprint).every((item) => spent.has(item)) ? ('stopped' as const) : ('tomorrow' as const) } : {}),
				// why: the weekly write is the default and needs no reason; only what the athlete's record raised is shown
				signals: r.signals.filter((s) => s.kind !== 'nextWeekUnwritten'),
				days: change ? dayChanges(change.before, change.after, r.from) : [],
				...(change ? { dose: { before: doseOf(change.before), after: doseOf(change.after) } } : {}),
				model: r.model,
				costUsd: r.costUsd,
				...(r.attempts !== undefined ? { attempts: r.attempts } : {})
			}
		];
	});
	return updates.toReversed();
}

export interface NextWrite {
	week: number;
	date: string;
}

// why: the tick's weekly floor (decide's nextWeekUnwritten): from Friday of week N it writes week N+1 if the coach has not; a missed Friday is written on the next tick
export function nextWeeklyWrite(today: string, blockStart: string, coachWeeks: readonly number[]): NextWrite | undefined {
	for (let week = Math.max(1, weekOf(blockStart, today)); week < planWeeks; week++) {
		const friday = addDays(blockStart, (week - 1) * 7 + 4);
		if (coachWeeks.includes(week + 1)) continue;
		return { week: week + 1, date: friday > today ? friday : today };
	}
	return undefined;
}

export const blockWeekOf = weekOf;
