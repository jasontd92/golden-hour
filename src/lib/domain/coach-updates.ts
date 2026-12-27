import { addDays, weekdayShort } from './calendar.ts';
import { itemsOf, planWeeks, raises, spentItems, weekOf, type Decision, type Signal } from './coach-decide.ts';
import { appliedOutlines, shownOutline, type ShownOutline } from './coach-outline.ts';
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

export type ShownAction = Decision['action'] | 'outline';

export type Retry = 'tomorrow' | 'stopped';

export interface CoachUpdate {
	id: string;
	at: string;
	today: string;
	action: ShownAction;
	week: number;
	from?: string;
	outcome: 'applied' | 'failed';
	retry?: Retry;
	// why: a failure with a later week written after it is still open while its own week lasts, and history once it is over
	followed?: true;
	signals: Signal[];
	days: DayChange[];
	dose?: { before: Dose; after: Dose };
	outline?: ShownOutline;
	testsLeftOut?: string[];
	model: string;
	costUsd: number;
	attempts?: number;
}

const idWords: Record<ShownAction, string> = { 'rewrite-week': 'week', 'rewrite-days': 'days', outline: 'outline' };
export const changeId = (today: string, action: ShownAction, week: number) => `${today}-w${String(week).padStart(2, '0')}-${idWords[action]}`;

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

// why: "weeks 6–8" when they follow on, otherwise each by name
export function weeksText(weeks: readonly number[]): string {
	const [first, last] = [weeks[0], weeks.at(-1)];
	if (first === undefined || last === undefined) return 'the weeks ahead';
	if (weeks.length === 1) return `week ${first}`;
	return last - first === weeks.length - 1 ? `weeks ${first}–${last}` : `weeks ${weeks.slice(0, -1).join(', ')} and ${last}`;
}

export function updateTitle(update: CoachUpdate, blockStart: string): string {
	if (update.action === 'outline') return update.outline ? `Outlined ${weeksText(update.outline.weeks.map((w) => w.week))}` : `Couldn't outline week ${update.week}`;
	if (update.action === 'rewrite-week') return update.outcome === 'applied' ? `Wrote week ${update.week}` : `Couldn't write week ${update.week}`;
	const from = update.from ?? update.today;
	if (update.outcome === 'failed') return `Couldn't rewrite ${span(from, saturdayOf(blockStart, update.week))}`;
	const changed = update.days.map((d) => d.date);
	if (changed.length === 0) return `Kept ${span(from, saturdayOf(blockStart, update.week))} as planned`;
	return `Rewrote ${span(changed[0] ?? from, changed.at(-1) ?? from)}`;
}

type ShownRecord = DecisionRecord & { action: ShownAction };

// why: a failure is told by what replaced it: a later try at the same things, or a later night's change to the same week. A later week written after it says nothing of it, and an outline changes no session, so only another outline or its week's own write answers one
const replaces = (next: ShownRecord, failed: ShownRecord): boolean => {
	if (raises(next.fingerprint, failed.fingerprint)) return true;
	if (next.outcome !== 'applied' || next.today <= failed.today) return false;
	return next.action === 'outline' ? failed.action === 'outline' : next.week === failed.week;
};

export function coachUpdates(log: readonly DecisionRecord[], changes: Readonly<Record<string, WeekChange>>): CoachUpdate[] {
	const records = log.filter((r): r is ShownRecord => r.action !== 'outline-ended');
	const outlines = new Map(appliedOutlines(log).map((o) => [o.outline, shownOutline(o)]));
	const ids = new Map<string, number>();
	const updates = records.flatMap((r, i): CoachUpdate[] => {
		const base = changeId(r.today, r.action, r.week);
		const seen = ids.get(base) ?? 0;
		ids.set(base, seen + 1);
		const id = seen === 0 ? base : `${base}-${seen + 1}`;
		if (r.outcome === 'failed' && records.slice(i + 1).some((next) => replaces(next, r))) return [];
		const outline = r.outcome === 'applied' && r.outline ? outlines.get(r.outline) : undefined;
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
				...(r.outcome === 'failed' && records.slice(i + 1).some((next) => next.action !== 'outline' && next.outcome === 'applied' && next.today > r.today && next.week > r.week) ? { followed: true as const } : {}),
				// why: the weekly write is the default and needs no reason; only what the athlete's record raised is shown
				signals: outline ? outline.causes.flatMap((c) => c.signals) : r.signals.filter((s) => s.kind !== 'nextWeekUnwritten'),
				...(outline ? { outline } : {}),
				...(r.outcome === 'applied' && r.testsLeftOut ? { testsLeftOut: r.testsLeftOut } : {}),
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

export const stillMatters = (update: CoachUpdate, blockStart: string, today: string) => !update.followed || update.week >= weekOf(blockStart, today);
