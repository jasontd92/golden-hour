import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { holdProblems, PlanWeek, restProblems, sessionRpeProblems, type PlanSession } from '#lib/domain/plan.ts';
import { mergeRevision, readCalendar, validationProblems, weekDays } from './head-coach.ts';

const readWeek = (file: string) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
// why: a frozen copy of the committee week 2 as of 2026-12-16, the base a revision is merged onto
const committee2 = readWeek('scripts/fixtures/served-2026-12-16/plan/week-02.json');
// why: counted and pinned claims use the frozen first travel version; the live week keeps changing as the coach revises it
const coach2 = readWeek('team/head-coach/samples/week-02-travel-v1.json');
const v1Calendar = 'team/head-coach/samples/locations-travel-v1.json';
const from = (sessions: PlanSession[], date: string) => sessions.filter((s) => s.date >= date);

describe('mergeRevision', () => {
	it('keeps the current sessions dated before the earliest revised session and takes the revision from there (rules out keeping the whole current week, or dropping the kept days)', () => {
		const revised = from(coach2, '2026-12-09');
		const merged = mergeRevision(committee2, revised);
		expect(merged.filter((s) => s.date < '2026-12-09')).toEqual(committee2.filter((s) => s.date < '2026-12-09'));
		expect(merged.filter((s) => s.date >= '2026-12-09')).toEqual(revised);
	});

	it('uses the earliest revised date even when the revision arrives out of order (rules out taking the first element as the cut-off)', () => {
		const revised = from(coach2, '2026-12-09').toReversed();
		const merged = mergeRevision(committee2, revised);
		expect(merged.map((s) => s.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
		expect(merged.find((s) => s.date === '2026-12-09')).toEqual(coach2.find((s) => s.date === '2026-12-09'));
	});

	it('returns the result in date order and as a valid PlanWeek (rules out concatenating unsorted)', () => {
		const merged = mergeRevision(committee2, from(coach2, '2026-12-10').toReversed());
		expect(merged.map((s) => s.date)).toEqual(merged.map((s) => s.date).toSorted());
		expect(PlanWeek.safeParse(merged).success).toBe(true);
	});

	it('a current session on or after the cut-off that the revision leaves out is dropped (rules out keeping current days the coach removed)', () => {
		const revised = from(coach2, '2026-12-09').filter((s) => s.date !== '2026-12-10');
		expect(mergeRevision(committee2, revised).map((s) => s.date)).not.toContain('2026-12-10');
	});

	it('refuses an empty revision (rules out silently returning the current week, or an empty week)', () => {
		expect(() => mergeRevision(committee2, [])).toThrow();
	});
});

describe('validationProblems on the frozen first travel week and calendar', () => {
	const calendar = readCalendar(v1Calendar);

	// why: re-prescribed for the typed-rest change: v1 predates the rest fields, so its only problems are now rest problems
	// why: re-prescribed again for session phases: v1 also predates the rpe field, so each of its sessions adds one rpe problem after the rest problems
	// why: re-prescribed again for timed holds: v1 writes its Dec 8 plank as "3 x 1, 60 s hold", so it adds one hold problem
	it('the v1 head-coach week 2 passes loads, calendar and equipment against the v1 calendar; its only problems are its rest problems, its plank written as reps and one missing rpe per session (rules out the script rejecting its own output, or validation leaving rest, holds or rpe out so the model never retries)', () => {
		const rest = coach2.flatMap(restProblems);
		const rpe = coach2.flatMap(sessionRpeProblems);
		expect(rest.length).toBeGreaterThan(0);
		expect(rpe).toHaveLength(coach2.length);
		const holds = coach2.flatMap(holdProblems);
		expect(holds).toEqual([expect.stringContaining('2026-12-08 Trunk')]);
		expect(validationProblems(coach2, calendar).toSorted()).toEqual([...rest, ...holds, ...rpe].toSorted());
	});

	it('the committee week 2 (all at home; the v1 calendar has Dec 7-10 globo or outdoor) fails on the calendar (rules out validation that skips the calendar)', () => {
		expect(validationProblems(committee2, calendar).length).toBeGreaterThan(0);
	});

	it('weekDays gives Monday to Saturday with home for unlisted days', () => {
		expect(weekDays('2026-12-07', calendar)).toEqual([
			{ date: '2026-12-07', options: ['globo', 'outdoor'] },
			{ date: '2026-12-08', options: ['globo', 'outdoor'] },
			{ date: '2026-12-09', options: ['globo', 'outdoor'] },
			{ date: '2026-12-10', options: ['globo', 'outdoor'] },
			{ date: '2026-12-11', options: ['home'] },
			{ date: '2026-12-12', options: ['home'] }
		]);
	});

	it('a missing calendar file means every day is home (rules out crashing when no travel is planned)', () => {
		expect(readCalendar('head-coach/does-not-exist.json')).toEqual({});
	});
});
