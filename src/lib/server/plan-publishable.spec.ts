import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocationCalendar } from '#lib/domain/locations.ts';
import { PlanWeek, restProblems, type PlanSession } from '#lib/domain/plan.ts';
import { withTimedHolds } from '../../../scripts/fixtures/timed-holds.ts';
import { loadPlan } from './plan.ts';

// why: no model calls; runGateway answers from a script and keeps the messages it was sent, so coach() is exercised as the tick calls it
const gw = vi.hoisted(() => ({ answers: [] as unknown[], messages: [] as string[] }));
vi.mock('../../../scripts/head-coach/gateway.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../scripts/head-coach/gateway.ts')>()),
	runGateway: vi.fn(async (message: string) => {
		gw.messages.push(message);
		if (gw.answers.length === 0) throw new Error('test script ran out: more model calls than the test allowed');
		return { output: { sessions: gw.answers.shift() }, costUsd: 0, seconds: 0 };
	})
}));
const { coach, publishedWeek, publishProblems, weekDays } = await import('../../../scripts/head-coach.ts');
const { grade } = await import('../../../scripts/evals/coach-eval.ts');
const { scenarios } = await import('../../../scripts/evals/coach-scenarios.ts');

// why: the coach reads plan/ and head-coach/weeks from the working directory, so these run in a scratch copy: the signed plan, and one coach week, week 3 with no Monday, so judging against plan/ alone or against the coach's weeks alone gives a different answer
const repo = process.cwd();
const week = (file: string): PlanSession[] => PlanWeek.parse(JSON.parse(readFileSync(path.join(repo, file), 'utf8')));
const signed2 = week('plan/week-02.json');
// why: re-prescribed for timed holds: its plank and L-sit are holdSets, so every case here also proves the app loads a coach week that has them
const coach2 = withTimedHolds(week('scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json'));
// why: the calendar that coach week was written for; under another, the location check would refuse it first
const calendar = JSON.parse(readFileSync(path.join(repo, 'scripts/fixtures/served-2026-12-16/head-coach/locations.json'), 'utf8')) as LocationCalendar;
const coach3 =week('plan/week-03.json').filter((s) => s.date !== '2026-12-14');
const files = (dir: string) => Object.fromEntries(readdirSync(dir).filter((name) => /^week-\d+\.json$/.test(name)).map((name) => [`/${dir}/${name}`, JSON.parse(readFileSync(path.join(dir, name), 'utf8')) as unknown]));
let travel: ReturnType<typeof scenarios>[number];
const docs = { athlete: 'athlete', current: 'current', profiles: {} };
let dir = '';

beforeAll(() => {
	dir = mkdtempSync(path.join(tmpdir(), 'publishable-'));
	for (const item of ['plan', 'prompts', 'schemas', 'scripts/fixtures/coach-tick']) cpSync(path.join(repo, item), path.join(dir, item), { recursive: true });
	process.chdir(dir);
	// why: built before the coach's weeks below are written, since no scenario can be made about the Monday missing from week 3
	travel = scenarios().find((s) => s.id === 'revise-w02-travel')!;
	mkdirSync(path.join(dir, 'head-coach/weeks'), { recursive: true });
	writeFileSync(path.join(dir, 'head-coach/weeks/week-03.json'), JSON.stringify(coach3));
	// why: the week being written already has an older coach version, which the new one replaces; judged beside it, every date would collide
	writeFileSync(path.join(dir, 'head-coach/weeks/week-02.json'), JSON.stringify(coach2));
});
afterAll(() => {
	process.chdir(repo);
	rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
	gw.answers = [];
	gw.messages = [];
});

const write = { mode: 'write' as const, week: 2, monday: '2026-12-07', days: weekDays('2026-12-07', calendar), prior: [], tests: [] };
const revise = (from: string) => ({ ...write, mode: 'revise' as const, from, current: signed2, keepLifts: [], note: '' });
const changed = (sessions: PlanSession[], date: string, change: (s: PlanSession) => void): PlanSession[] => {
	const copy = structuredClone(sessions);
	change(copy.find((s) => s.date === date)!);
	return copy;
};
const statesRest = (s: PlanSession) => { s.blocks[0]!.notes = 'Rest two minutes between sets.'; };
// why: what the app's build says of the live weeks with this one published: its reasons, or none if it builds
const appSays = (published: PlanSession[]): string[] => {
	try {
		loadPlan(files('plan'), { ...files('head-coach/weeks'), '/head-coach/weeks/week-02.json': published });
		return [];
	} catch (error) {
		const [title, ...reasons] = (error as Error).message.split('\n');
		if (title !== 'head-coach/weeks:') throw error;
		return reasons;
	}
};

const from = '2026-12-09';
const kept = signed2.filter((s) => s.date < from);
const ahead = coach2.filter((s) => s.date >= from);
// why: a week spans at most seven days, so it starts on Wednesday to reach week 3's Tuesday
const colliding = changed(ahead, '2026-12-12', (s) => { s.date = '2026-12-15'; });
type Request = Parameters<typeof publishProblems>[0];
const weeks: [string, Request, PlanSession[], RegExp | undefined][] = [
	['a good coach week', write, coach2, undefined],
	['a week stating rest in text', write, changed(coach2, '2026-12-07', statesRest), /2026-12-07 .*restSeconds/],
	['a week with a session on a day week 3 has', write, colliding, /two sessions on 2026-12-15/],
	['a week with a session on the Monday only plan/ week 3 has, which the coach\'s week 3 replaced', write, changed(coach2.slice(1), '2026-12-12', (s) => { s.date = '2026-12-14'; }), undefined],
	['a revision that keeps signed days stating rest', revise(from), ahead, undefined],
	['a revision whose own day states rest', revise(from), changed(ahead, '2026-12-10', statesRest), /2026-12-10 .*restSeconds/],
	['a revision that also rewrote a day behind the athlete', revise(from), [...changed(coach2, '2026-12-07', statesRest).filter((s) => s.date < from), ...ahead], undefined]
];

describe('one definition of publishable: the app, the coach\'s retry and the evals agree', () => {
	it('the coach week carries a plank and an L-sit as holdSets (base: rules out the cases below passing with no hold for the app to load)', () => {
		expect(coach2.flatMap((s) => s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'holdSets' ? [p.movement] : []))))).toEqual(['plank', 'l_sit']);
	});

	it('the signed days a revision keeps do state rest in text (base: rules out the kept-day cases passing because there is nothing to exempt)', () => {
		expect(kept.length).toBeGreaterThan(0);
		expect(kept.flatMap(restProblems).length).toBeGreaterThan(0);
	});

	it.each(weeks)('%s: the app, the retry and the grade give one answer, for the same reasons (rules out each having its own rules, judging the raw answer, or judging without the other live weeks)', (_, request, answer, reason) => {
		const app = appSays(publishedWeek(request, answer));
		if (reason) expect(app.join('\n')).toMatch(reason);
		else expect(app).toEqual([]);
		expect(publishProblems(request, answer)).toEqual(app);
		const check = grade({ ...travel, request, original: signed2, expect: { ...travel.expect, job: request.mode === 'write' ? 'rewrite-week' : 'rewrite-days', from: request.mode === 'write' ? undefined : from } }, answer).find((c) => c.id === 'app-serves-it');
		expect(check).toMatchObject({ pass: app.length === 0, tier: 'invariant' });
		if (reason) expect(check?.detail).toMatch(reason);
	});
});

describe('the coach is told what the app would say, once the kept days are merged in', () => {
	it('an answer colliding with week 3 is sent back with the app\'s own reason, and the corrected one is accepted (rules out finding out only when the app fails to build)', async () => {
		gw.answers = [colliding, coach2];
		const run = await coach(write, docs, calendar, 'provider/model');
		expect(run.attempts).toBe(2);
		expect(gw.messages[0]).not.toContain('two sessions on');
		const reasons = appSays(colliding);
		expect(reasons).not.toEqual([]);
		for (const reason of reasons) expect(gw.messages[1]).toContain(reason);
		expect(appSays(publishedWeek(write, run.sessions))).toEqual([]);
	});

	it.each([
		['leaves out the days behind the athlete', ahead],
		['returns them as signed, rest text and all', [...kept, ...ahead]],
		['returns one changed, with rest text', [...changed(kept, kept[0]!.date, (s) => { s.title = 'Changed'; statesRest(s); }), ...ahead]]
	])('a revision whose answer %s is accepted first time, and the signed days are published word for word (rules out asking the model to fix signed text it cannot change)', async (_, answer) => {
		gw.answers = [answer];
		const run = await coach(revise(from), docs, calendar, 'provider/model');
		expect(run.attempts).toBe(1);
		const published = publishedWeek(revise(from), run.sessions);
		expect(published.filter((s) => s.date < from)).toEqual(kept);
		expect(appSays(published)).toEqual([]);
	});

	it('a revision with rest text on a day of its own is sent back naming that day and no kept day (rules out exempting the whole week because it holds signed days)', async () => {
		gw.answers = [[...kept, ...changed(ahead, '2026-12-10', statesRest)], ahead];
		const run = await coach(revise(from), docs, calendar, 'provider/model');
		expect(run.attempts).toBe(2);
		const told = gw.messages[1]!.slice(gw.messages[0]!.length);
		expect(told).toContain('2026-12-10');
		for (const { date } of kept) expect(told).not.toContain(date);
	});
});
