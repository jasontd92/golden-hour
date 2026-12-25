import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '#lib/domain/calendar.ts';
import { dayChanges, type WeekChange } from '#lib/domain/coach-updates.ts';
import { LocationCalendar } from '#lib/domain/locations.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { frozenRepo } from '../../../scripts/fixtures/frozen-repo.ts';
import { blockStart, testProblems, validationProblems } from '../../../scripts/head-coach.ts';
import { plannedTests } from '../../../scripts/head-coach/context.ts';
import { loadCoachUpdates, parseDecisions } from './coach.ts';
import { loadPlan } from './plan.ts';

const repo = path.resolve(import.meta.dirname, '../../..');
const script = path.join(repo, 'scripts/busy-head-coach.ts');
// why: only PATH, so neither the developer's git settings nor a GIT_DIR from a hook reaches the scratch repositories
const env = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

const dirs: string[] = [];
afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const git = (dir: string, ...args: string[]) => {
	const run = spawnSync('git', ['-c', 'user.name=oracle', '-c', 'user.email=oracle@example.com', ...args], { cwd: dir, env, encoding: 'utf8' });
	if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr}`);
};
// why: a scratch working directory whose head-coach/ is the copy served on 2026-12-16, so no run here can touch the real one
const scratch = () => {
	const dir = frozenRepo();
	dirs.push(dir);
	return dir;
};
const committed = (prepare: (dir: string) => void = () => undefined) => {
	const dir = scratch();
	prepare(dir);
	git(dir, 'init', '-q');
	git(dir, 'add', '-A', 'head-coach');
	git(dir, 'commit', '-qm', 'fixture');
	return dir;
};
const generate = (dir: string) => spawnSync(process.execPath, [script], { cwd: dir, env, encoding: 'utf8' });
const filesIn = (dir: string): Record<string, string> =>
	Object.fromEntries(
		readdirSync(path.join(dir, 'head-coach'), { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => path.join(entry.parentPath, entry.name))
			.sort()
			.map((file) => [path.relative(dir, file), readFileSync(file, 'utf8')])
	);
// why: names only, since a whole week in a failure message buries the reason
const differing = (a: Record<string, string>, b: Record<string, string>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((file) => a[file] !== b[file]);

const plan = readdirSync(path.join(repo, 'plan'))
	.filter((name) => /^week-\d+\.json$/.test(name))
	.sort()
	.map((name) => PlanWeek.parse(JSON.parse(readFileSync(path.join(repo, 'plan', name), 'utf8'))));

describe('claim: the busy head-coach/ is valid and busy, whatever head-coach/ held before', () => {
	let written: Record<string, string> = {};
	const under = (prefix: string) => Object.fromEntries(Object.entries(written).filter(([file]) => file.startsWith(prefix)).map(([file, text]) => [`/${file}`, JSON.parse(text) as unknown]));
	const weeks = () => Object.values(under('head-coach/weeks/')).map((week) => PlanWeek.parse(week));
	const decisions = () => parseDecisions(written['head-coach/decisions.jsonl'] ?? '');

	beforeAll(() => {
		const dir = committed();
		const run = generate(dir);
		expect(run.status, run.stderr).toBe(0);
		written = filesIn(dir);
	});

	it('two different committed head-coach/ directories give byte-identical data (rules out building on the live weeks, or leaving an old week, change or decision behind)', () => {
		const other = committed((dir) => {
			writeFileSync(path.join(dir, 'head-coach/locations.json'), '{}\n');
			writeFileSync(path.join(dir, 'head-coach/decisions.jsonl'), '{"left":"behind"}\n');
			mkdirSync(path.join(dir, 'head-coach/changes'), { recursive: true });
			writeFileSync(path.join(dir, 'head-coach/changes/2026-12-18-w04-week.json'), '{}\n');
			writeFileSync(path.join(dir, 'head-coach/weeks/week-02.json'), '[]\n');
			writeFileSync(path.join(dir, 'head-coach/weeks/week-99.json'), '[]\n');
		});
		const run = generate(other);
		expect(run.status, run.stderr).toBe(0);
		expect(differing(written, filesIn(other))).toEqual([]);
	});

	it('every date from the first day of the block to its last session has a stay away from home, Sundays included (rules out stays on training days only, or a calendar that ends early)', () => {
		const calendar = LocationCalendar.parse(JSON.parse(written['head-coach/locations.json']!));
		const last = plan.at(-1)!.at(-1)!.date;
		const dates: string[] = [];
		for (let date = blockStart; date <= last; date = addDays(date, 1)) dates.push(date);
		expect(dates).toHaveLength(90);
		expect(dates.filter((date) => !calendar[date] || [calendar[date]].flat().includes('home'))).toEqual([]);
	});

	it('the app serves a coach week for each of the 13 weeks, in place of the signed one (rules out a week the build refuses, or one never written)', () => {
		const served = loadPlan(Object.fromEntries(plan.map((week, i) => [`/plan/${i}.json`, week])), under('head-coach/weeks/'));
		expect(weeks().map((week) => week[0]!.week).sort((a, b) => a - b)).toEqual(plan.map((week) => week[0]!.week));
		expect(served).toEqual(weeks().flat().sort((a, b) => a.date.localeCompare(b.date)));
	});

	it('each of the 13 weeks differs from the signed plan in what the athlete would train (rules out a week copied from plan/, on which a test that depends on the live week still passes)', () => {
		const same = weeks().filter((week) => dayChanges(plan.find((signed) => signed[0]!.week === week[0]!.week)!, week).length === 0);
		expect(same.map((week) => `week ${week[0]!.week}`)).toEqual([]);
	});

	it('every day the coach wrote passes the checks its real answers must pass, and every planned test is kept (rules out holds written as reps, a missing session RPE, a load or movement its place lacks, or a lost benchmark)', () => {
		const signed = new Set(plan.flat().map((session) => JSON.stringify(session)));
		const coached = weeks().flat().filter((session) => !signed.has(JSON.stringify(session)));
		expect(coached.length).toBeGreaterThan(0);
		// why: the athlete can set a stay after the coach has written the day, so a day planned elsewhere is valid live data; each day is judged at the place it was written for
		const asWritten = (sessions: PlanSession[]) => Object.fromEntries(sessions.map((s) => [s.date, s.location]));
		expect(validationProblems(coached, asWritten(coached))).toEqual([]);
		expect(plan.flatMap((week) => testProblems(plannedTests(week), weeks().find((w) => w[0]!.week === week[0]!.week)!))).toEqual([]);
	});

	it('each week has one applied decision whose change file holds the signed week before and the served week after, and the app shows all 13 (rules out a decision with no change, a change nobody refers to, or one that disagrees with the live week)', () => {
		const changes = under('head-coach/changes/') as Record<string, WeekChange>;
		expect(decisions().map((d) => [d.week, d.outcome])).toEqual(plan.map((week) => [week[0]!.week, 'applied']));
		expect(Object.keys(changes).sort()).toEqual(decisions().map((d) => `/head-coach/changes/${d.change}.json`).sort());
		for (const decision of decisions()) {
			const { before, after } = changes[`/head-coach/changes/${decision.change}.json`]!;
			expect(before, `week ${decision.week} before`).toEqual(plan.find((week) => week[0]!.week === decision.week));
			expect(after, `week ${decision.week} after`).toEqual(weeks().find((week) => week[0]!.week === decision.week));
		}
		const updates = loadCoachUpdates({ '/head-coach/decisions.jsonl': written['head-coach/decisions.jsonl']! }, changes);
		expect(updates.filter((u) => u.outcome === 'applied' && u.dose).map((u) => u.week).sort((a, b) => a - b)).toEqual(plan.map((week) => week[0]!.week));
	});
});

describe('claim: it refuses to run while head-coach/ holds work git could not bring back, and changes nothing', () => {
	const calendar = (dir: string) => path.join(dir, 'head-coach/locations.json');
	const newWeek = (dir: string) => writeFileSync(path.join(dir, 'head-coach/weeks/week-07.json'), '[]\n');

	it.each<[string, (dir: string) => void]>([
		['an edited file', (dir) => appendFileSync(calendar(dir), '\n')],
		['an edit already staged', (dir) => { appendFileSync(calendar(dir), '\n'); git(dir, 'add', 'head-coach'); }],
		['a new file git does not track', newWeek],
		['a new file git ignores', (dir) => { writeFileSync(path.join(dir, '.gitignore'), 'week-07.json\n'); newWeek(dir); }],
		['a new file, where the developer has told git not to list untracked files', (dir) => { git(dir, 'config', 'status.showUntrackedFiles', 'no'); newWeek(dir); }]
	])('%s: it exits non-zero and every file is as it was (rules out asking git only about tracked files, or checking after the first delete)', (_, change) => {
		const dir = committed();
		change(dir);
		const before = filesIn(dir);
		const run = generate(dir);
		expect(differing(before, filesIn(dir))).toEqual([]);
		expect(run.status).not.toBe(0);
	});

	it('outside a git repository it exits non-zero and every file is as it was (rules out reading a failed git call as "nothing to lose")', () => {
		const dir = scratch();
		const before = filesIn(dir);
		expect(generate(dir).status).not.toBe(0);
		expect(differing(before, filesIn(dir))).toEqual([]);
	});
});
