import type { CoachUpdate, DecisionRecord, Outline, OutlineCause } from './coach-updates.ts';
import type { Signal } from './coach-decide.ts';
import type { PlanSession } from './plan.ts';
import type { TimeOffReason } from './time-off.ts';

// why: which outline still speaks is read from the decision log in one place, so the tick that follows an outline and the screens that show it cannot disagree

export interface LoggedOutline {
	outline: Outline;
	// why: how the log read after this outline, because a trip can end, come back and be outlined again
	since: readonly DecisionRecord[];
}

export const isAppliedOutline = (d: DecisionRecord): d is DecisionRecord & { outline: Outline } => d.action === 'outline' && d.outcome === 'applied' && d.outline !== undefined;

export const appliedOutlines = (log: readonly DecisionRecord[]): LoggedOutline[] => log.flatMap((d, i) => (isAppliedOutline(d) ? [{ outline: d.outline, since: log.slice(i + 1) }] : []));

export const endOf = (since: readonly DecisionRecord[], { week, cause }: OutlineCause): DecisionRecord | undefined => since.find((d) => d.ended?.some((e) => e.week === week && e.cause === cause));

export interface OutlineMove {
	id: string;
	from: number;
	lostIn: number;
	to: number | null;
	// why: the trip that moved it changed before its week, so the test is back where the block plan has it
	ended: boolean;
}

export interface ShownOutline {
	causes: { week: number; signals: Signal[]; ended: boolean }[];
	weeks: Outline['weeks'];
	tests: OutlineMove[];
	over?: { kind: 'ended'; on: string } | { kind: 'replaced' };
}

// why: a cause is written "<date>@<place>" or "<date>@off_<reason>", joined by "+" (scripts/head-coach/outline.ts)
export function causeSignals(cause: string): Signal[] {
	const days = cause
		.split('+')
		.filter(Boolean)
		.map((day) => {
			const [date = '', where = ''] = day.split('@');
			return { date, where };
		});
	const off = days.filter((d) => d.where.startsWith('off_')).map((d) => ({ date: d.date, reason: d.where.slice('off_'.length) as TimeOffReason }));
	const away = days.filter((d) => !d.where.startsWith('off_'));
	return [...(off.length > 0 ? [{ kind: 'timeOffAhead' as const, days: off }] : []), ...(away.length > 0 ? [{ kind: 'awayUnplanned' as const, dates: away.map((d) => d.date), places: away.map((d) => d.where) }] : [])];
}

export function shownOutline({ outline, since }: LoggedOutline): ShownOutline {
	const end = outline.causes.map((c) => endOf(since, c)).find((d) => d !== undefined);
	const over = end ? { kind: 'ended' as const, on: end.today } : since.some(isAppliedOutline) ? { kind: 'replaced' as const } : undefined;
	return {
		causes: outline.causes.map((c) => ({ week: c.week, signals: causeSignals(c.cause), ended: endOf(since, c) !== undefined })),
		weeks: outline.weeks,
		tests: outline.tests.map(({ id, from, lostIn, to }) => ({ id, from, lostIn, to, ended: outline.causes.some((c) => c.week === lostIn && endOf(since, c) !== undefined) })),
		...(over ? { over } : {})
	};
}

export interface OutlinedWeek {
	week: number;
	update: string;
	intent?: string;
	tests: { id: string; from: number; to: number | null }[];
}

// why: what the outlines say of the weeks still to be written. A written week speaks for itself. Where a test is now follows the tick's own order (placedTests in scripts/head-coach/outline.ts): a written week that holds it, then the latest move that still stands. Unlike the tick, it never names a written week that lacks the test
export function outlinedWeeks(updates: readonly CoachUpdate[], plan: readonly PlanSession[], written: readonly number[]): OutlinedWeek[] {
	const outlines = updates.flatMap((u) => (u.outline ? [{ id: u.id, outline: u.outline }] : []));
	const current = outlines.find((o) => !o.outline.over);
	const off = new Set(outlines.flatMap((o) => o.outline.causes.filter((c) => !c.ended).flatMap((c) => c.signals.flatMap((s) => (s.kind === 'timeOffAhead' ? s.days.map((d) => d.date) : [])))));
	// why: a session on a day off will not be trained, so a test there is not held
	const holds = (week: number | null, id: string) => week !== null && written.includes(week) && plan.some((s) => s.week === week && s.tests?.includes(id) && !off.has(s.date));
	const stands = (move: OutlineMove) => holds(move.to, move.id) || (!move.ended && !(move.to !== null && written.includes(move.to)) && !holds(move.lostIn, move.id));
	const standing = outlines.flatMap((o) => o.outline.tests.filter(stands).map((t) => ({ ...t, update: o.id })));
	const latest = standing.filter((t, i) => standing.findIndex((other) => other.id === t.id && other.from === t.from) === i);
	// why: a test sent back to its own week has not moved, and it hides the older moves that took it away
	const moves = latest.filter((t) => t.to !== t.from);
	const weeks = [...new Set([...(current?.outline.weeks.map((w) => w.week) ?? []), ...moves.flatMap((m) => (m.to === null ? [m.from] : [m.from, m.to]))])];
	return weeks
		.filter((week) => !written.includes(week))
		.toSorted((a, b) => a - b)
		.map((week) => {
			const intent = current?.outline.weeks.find((w) => w.week === week)?.intent;
			const tests = moves.filter((m) => m.from === week || m.to === week);
			return { week, update: (intent ? current?.id : tests[0]?.update) ?? '', ...(intent ? { intent } : {}), tests: tests.map(({ id, from, to }) => ({ id, from, to })) };
		});
}
