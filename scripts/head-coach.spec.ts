import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanWeek, restProblems, type PlanSession } from '#lib/domain/plan.ts';
import { mergeRevision, readCalendar, validationProblems, weekDays } from './head-coach.ts';

const readWeek = (file: string) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
// why: rest fields, and the Rest detail they replace, removed: what is left is what a log attaches to and what the athlete does
const withoutRest = (session: PlanSession) => ({
	...session,
	blocks: session.blocks.map(({ restSeconds: _r, alternate: _a, detail, ...b }) => {
		const kept = (detail ?? []).filter((d) => d.label.toLowerCase() !== 'rest');
		return {
			...b,
			...(kept.length > 0 ? { detail: kept } : {}),
			prescriptions: b.prescriptions.map((p) => {
				if (p.kind !== 'percentSets' && p.kind !== 'fixedSets') return p;
				const { restSeconds: _pr, ...rest } = p;
				return rest;
			})
		};
	})
});
const committee2 = readWeek('plan/week-02.json');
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
	it('the v1 head-coach week 2 passes loads, calendar and equipment against the v1 calendar; its only problems are its rest problems (rules out the script rejecting its own output, or validation leaving rest out so the model never retries)', () => {
		const rest = coach2.flatMap(restProblems);
		expect(rest.length).toBeGreaterThan(0);
		expect(validationProblems(coach2, calendar)).toEqual(rest);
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

describe('the live head-coach week 2 (invariants only; the coach keeps revising it)', () => {
	const live = readWeek('head-coach/weeks/week-02.json');

	it('passes loads, calendar and equipment against the live calendar (rules out committing a revision the validator would reject)', () => {
		expect(validationProblems(live, readCalendar())).toEqual([]);
	});

	// why: re-prescribed for the typed-rest change: the live Monday gained rest fields and lost its Rest detail; everything a log attaches to is unchanged
	it('Monday is the committee Monday the athlete logged, same id and content apart from rest (rules out a revision that rewrites or re-ids a done day, detaching its log)', () => {
		const committeeMonday = committee2.find((s) => s.date === '2026-12-07');
		const liveMonday = live.find((s) => s.date === '2026-12-07');
		expect(committeeMonday?.id).toBe('evo5-w02-mon');
		expect(liveMonday?.id).toBe('evo5-w02-mon');
		expect(withoutRest(liveMonday!)).toEqual(withoutRest(committeeMonday!));
		// why: the v1 Monday (Squat + Press + Couplet at globo) is the wrong revision this check must catch
		expect(withoutRest(coach2.find((s) => s.date === '2026-12-07')!)).not.toEqual(withoutRest(committeeMonday!));
	});

	it('Monday\'s logged prescriptions keep their block and prescription indices: Back squat is block 1, main percentSets 0, back-off percentSets 1 (rules out a rest edit that inserts or reorders prescriptions)', () => {
		const shape = (s: PlanSession) => s.blocks.map((b) => `${b.name}: ${b.prescriptions.map((p) => p.kind).join(',')}`);
		const liveMonday = live.find((s) => s.date === '2026-12-07')!;
		expect(shape(liveMonday)).toEqual(shape(committee2.find((s) => s.date === '2026-12-07')!));
		expect(shape(liveMonday)[1]).toBe('Back squat: percentSets,percentSets,freeText');
	});
});
