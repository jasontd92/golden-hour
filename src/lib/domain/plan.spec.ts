import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { freeTextInWorkBlocks, PlanSession, PlanWeek, sessionMinutes } from './plan.ts';

const weekOne: unknown = JSON.parse(
	readFileSync(new URL('../../../plan/week-01.json', import.meta.url), 'utf8')
);

describe('plan/week-01.json', () => {
	const week = PlanWeek.parse(weekOne);

	it('parses without loss', () => {
		expect(week).toStrictEqual(weekOne);
	});

	it('is Tue 2026-12-01 to Sat 2026-12-05; the dropped Monday and Sunday have no session', () => {
		expect(week.map((s) => s.date)).toStrictEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
		expect(week.map(sessionMinutes)).toSatisfy((minutes: number[]) => minutes.every((m) => m > 0));
	});

	it('finds the coaches’ own words in work blocks, never in a warm-up or cool-down', () => {
		const used = freeTextInWorkBlocks(week);
		expect(used.map((u) => u.block)).toContain('Long run');
		expect(used.filter((u) => /^(?:Warm-up|Cool-down)$/.test(u.block))).toStrictEqual([]);
	});
});

describe('PlanSession identity', () => {
	const session = PlanSession.parse((weekOne as unknown[])[0]);

	it('needs an id and a list of signing coaches (rules out sessions identified by date alone)', () => {
		expect(PlanSession.safeParse({ ...session, id: undefined }).success).toBe(false);
		expect(PlanSession.safeParse({ ...session, id: '2026-12-01' }).success).toBe(false);
		expect(PlanSession.safeParse({ ...session, signedBy: undefined }).success).toBe(false);
		expect(PlanSession.safeParse({ ...session, signedBy: ['galloway'] }).success).toBe(false);
	});
});

describe('PlanSession rejects what the debate must not emit', () => {
	const session = PlanSession.parse((weekOne as unknown[])[0]);
	const withBlock = (prescription: unknown) => ({
		...session,
		blocks: [{ name: 'X', kind: 'metcon', minutes: 10, hard: true, prescriptions: [prescription] }]
	});

	it('an unknown prescription kind or key', () => {
		expect(PlanSession.safeParse(withBlock({ kind: 'tabata', movements: [] })).success).toBe(false);
		expect(PlanSession.safeParse(withBlock({ kind: 'freeText', text: 'x', load: 5 })).success).toBe(false);
	});

	it('a movement outside data/curated/movements.json', () => {
		expect(PlanSession.safeParse(withBlock({ kind: 'amrap', minutes: 5, movements: [{ movement: 'moonwalk', reps: 5 }] })).success).toBe(false);
	});

	it('a movement with no amount, or two', () => {
		const amrap = (work: object) => withBlock({ kind: 'amrap', minutes: 5, movements: [{ movement: 'run', ...work }] });
		expect(PlanSession.safeParse(amrap({ meters: 200 })).success).toBe(true);
		expect(PlanSession.safeParse(amrap({})).success).toBe(false);
		expect(PlanSession.safeParse(amrap({ meters: 200, seconds: 60 })).success).toBe(false);
	});

	it('a week outside the 13-week evolution', () => {
		expect(PlanSession.safeParse({ ...session, week: 13 }).success).toBe(true);
		expect(PlanSession.safeParse({ ...session, week: 14 }).success).toBe(false);
		expect(PlanSession.safeParse({ ...session, week: 0 }).success).toBe(false);
	});

	it('a week file out of order, spanning more than seven days, or mixing weeks', () => {
		const on = (date: string, week = 1) => ({ ...session, date, week });
		expect(PlanWeek.safeParse([on('2026-12-07'), on('2026-12-13')]).success).toBe(true);
		expect(PlanWeek.safeParse([on('2026-12-08'), on('2026-12-07')]).success).toBe(false);
		expect(PlanWeek.safeParse([on('2026-12-07'), on('2026-12-07')]).success).toBe(false);
		expect(PlanWeek.safeParse([on('2026-12-07'), on('2026-12-14')]).success).toBe(false);
		expect(PlanWeek.safeParse([on('2026-12-07'), on('2026-12-08', 2)]).success).toBe(false);
	});
});
