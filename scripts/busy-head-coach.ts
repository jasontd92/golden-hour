import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { addDays, weekdayShort } from '#lib/domain/calendar.ts';
import { changeId, type DecisionRecord, type WeekChange } from '#lib/domain/coach-updates.ts';
import { LocationCalendar } from '#lib/domain/locations.ts';
import { holdProblems, PlanWeek, sessionRpeProblems, type Location, type PlanSession } from '#lib/domain/plan.ts';
import { servePlan } from '#lib/domain/serve-plan.ts';
import { withTimedHolds } from './fixtures/timed-holds.ts';
import { weekDose } from './head-coach/dose.ts';
import { blockStart } from './head-coach.ts';
import { formatCalendar } from './locations-pull.ts';
import { compactJson, weekFileName } from './plan-generate.ts';

const stays: readonly Location[] = ['hotel', 'outdoor', 'globo', 'rec'];

// why: the coach may not cap a time trial, so a test day carries no cap
const uncapped = (blocks: PlanSession['blocks']): PlanSession['blocks'] =>
	blocks.map((b) => ({
		...b,
		prescriptions: b.prescriptions.map((p) => {
			if (p.kind !== 'forTime') return p;
			const { timeCapMinutes: _cap, ...rest } = p;
			return rest;
		})
	}));

export interface BusyHeadCoach {
	calendar: LocationCalendar;
	weeks: PlanWeek[];
	decisions: DecisionRecord[];
	changes: Record<string, WeekChange>;
}

// why: built from the signed plan and one frozen week the coach really wrote, never from today's head-coach/, so the same pull request always meets the same data
export function busyHeadCoach(plan: readonly PlanWeek[], written: PlanWeek): BusyHeadCoach {
	const byWeekday = new Map(written.map((s) => [weekdayShort(s.date), s]));
	const weeks = plan.map((week) =>
		week.map((planned) => {
			const coached = byWeekday.get(weekdayShort(planned.date));
			if (!coached) throw new Error(`the coach's frozen week has no session for ${planned.date}`);
			const { tests: _tests, ...rest } = coached;
			// why: the coach may rewrite a test day as long as the test's id stays, so those days are rewritten too
			return { ...rest, ...(planned.tests ? { tests: planned.tests, blocks: uncapped(coached.blocks) } : {}), rpe: coached.rpe ?? 5, id: planned.id, date: planned.date, week: planned.week, signedBy: [] };
		})
	);
	const problems = [...servePlan(plan, weeks).problems, ...weeks.flat().flatMap((s) => [...holdProblems(s), ...sessionRpeProblems(s)])];
	if (problems.length > 0) throw new Error(`the coach could not have published these weeks:\n${problems.join('\n')}`);
	const lastDay = weeks.at(-1)?.at(-1)?.date ?? blockStart;
	const calendar: LocationCalendar = {};
	for (let date = blockStart, n = 0; date <= lastDay; date = addDays(date, 1), n++) calendar[date] = stays[n % stays.length]!;
	const changes: Record<string, WeekChange> = {};
	const decisions = weeks.map((after, i): DecisionRecord => {
		const week = after[0]!.week;
		const today = addDays(blockStart, (week - 1) * 7 - 3);
		const change = changeId(today, 'rewrite-week', week);
		changes[change] = { before: plan[i]!, after };
		return { at: `${today}T10:00:00.000Z`, today, fingerprint: `rewrite-week|w${week}|next:${week}`, action: 'rewrite-week', week, signals: [{ kind: 'nextWeekUnwritten', week }], model: 'busy-head-coach', outcome: 'applied', costUsd: 0, seconds: 0, attempts: 1, dose: weekDose(after), change };
	});
	return { calendar, weeks, decisions, changes };
}

// why: it replaces head-coach/, so it stops unless git can bring back everything there: git restore head-coach && git clean -fd head-coach
if (import.meta.main) {
	if (execFileSync('git', ['status', '--porcelain', '--ignored', '--untracked-files=all', '--', 'head-coach'], { encoding: 'utf8' }) !== '') throw new Error('head-coach/ has changes that are not committed; commit or remove them first');
	const readWeek = (file: string) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
	const plan = Array.from({ length: 13 }, (_, i) => readWeek(path.join('plan', weekFileName(i + 1))));
	// why: the coach wrote this week before holds had to be timed, and could not publish it as it stands now
	const written = withTimedHolds(readWeek('scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json'));
	const busy = busyHeadCoach(plan, written);
	for (const dir of ['weeks', 'changes']) {
		rmSync(path.join('head-coach', dir), { recursive: true, force: true });
		mkdirSync(path.join('head-coach', dir), { recursive: true });
	}
	writeFileSync('head-coach/locations.json', formatCalendar(busy.calendar));
	for (const week of busy.weeks) writeFileSync(path.join('head-coach/weeks', weekFileName(week[0]!.week)), `${compactJson(week)}\n`);
	for (const [id, change] of Object.entries(busy.changes)) writeFileSync(path.join('head-coach/changes', `${id}.json`), `${compactJson(change)}\n`);
	writeFileSync('head-coach/decisions.jsonl', busy.decisions.map((d) => `${JSON.stringify(d)}\n`).join(''));
	console.log(`head-coach/ now has a stay on all ${Object.keys(busy.calendar).length} days and ${busy.weeks.length} rewritten weeks`);
}
