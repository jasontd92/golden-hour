import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Decision } from '#lib/domain/coach-decide.ts';
import type { DecisionRecord, WeekChange } from '#lib/domain/coach-updates.ts';
import { LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { failureReason, type TickContext } from './coach-tick.ts';
import { coach } from './head-coach.ts';
import { recordWindow } from './head-coach/record.ts';

// why: no model calls and no network. coach() answers from a script of real weeks; the rest of the tick (mergeRevision, the week file, the change file) runs as production runs it, in a scratch copy of the repo's head-coach/ and plan/ layout
const repo = process.cwd();
const frozen = path.join(repo, 'scripts/fixtures/served-2026-12-16');
const read = (file: string): PlanSession[] => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
const planWeek2 = read(path.join(frozen, 'plan/week-02.json'));
const coachWeek2 = read(path.join(frozen, 'head-coach/weeks/week-02.json'));
const calendar = LocationCalendar.parse(JSON.parse(readFileSync(path.join(repo, 'scripts/fixtures/coach-tick/locations.json'), 'utf8')));

const model = vi.hoisted(() => ({ answers: [] as ({ sessions: unknown[] } | Error)[] }));
vi.mock('./head-coach.ts', async (importOriginal) => {
	const real = await importOriginal<typeof import('./head-coach.ts')>();
	return {
		...real,
		readCalendar: () => calendar,
		readDocs: () => ({ athlete: 'athlete', current: 'current', profiles: {} }),
		coach: vi.fn(async () => {
			const next = model.answers.shift();
			if (!next) throw new Error('test script ran out: more model calls than the test allowed');
			if (next instanceof Error) throw next;
			return { sessions: next.sessions, costUsd: 0.05, seconds: 60, attempts: 1 };
		})
	};
});

type Act = (decision: Decision, today: string, model: string, verify: string | undefined) => Promise<DecisionRecord>;
const tick = (await import('./coach-tick.ts')) as unknown as { act?: Act; changesDir: string };
const act: Act = (...args) => {
	if (!tick.act) throw new Error('scripts/coach-tick.ts must export act(decision, today, model, verify), the step that applies one decision, so the change file it writes can be proven without a model or the network');
	return tick.act(...args);
};

const away = { kind: 'awayUnplanned' as const, dates: ['2026-12-08', '2026-12-09', '2026-12-10'] };
const revise: Decision = { action: 'rewrite-days', week: 2, from: '2026-12-08', signals: [away], note: 'Away 12-08 to 12-10', fingerprint: 'fp-away' };
const writeWeek: Decision = { action: 'rewrite-week', week: 2, signals: [{ kind: 'nextWeekUnwritten', week: 2 }], fingerprint: 'fp-week' };

let scratch: string;
const changeFiles = () => (existsSync(tick.changesDir) ? readdirSync(tick.changesDir) : []);
const changeOf = (record: DecisionRecord): WeekChange => {
	const json = JSON.parse(readFileSync(path.join(tick.changesDir, `${record.change}.json`), 'utf8')) as { before: unknown; after: unknown };
	return { before: PlanWeek.parse(json.before), after: PlanWeek.parse(json.after) };
};
const published = () => read('head-coach/weeks/week-02.json');

beforeEach(() => {
	scratch = mkdtempSync(path.join(tmpdir(), 'coach-tick-changes-'));
	mkdirSync(path.join(scratch, 'plan'), { recursive: true });
	cpSync(path.join(frozen, 'plan/week-02.json'), path.join(scratch, 'plan/week-02.json'));
	process.chdir(scratch);
	model.answers = [];
});

afterEach(() => {
	process.chdir(repo);
	rmSync(scratch, { recursive: true, force: true });
});

describe('claim (1): every applied decision keeps the week before and after', () => {
	it('the changes dir is head-coach/changes', () => {
		expect(tick.changesDir).toBe('head-coach/changes');
	});

	it('an applied revision with no coach week yet writes {before: the block plan\'s week, after: the published week} and names the file as change on its record (rules out before taken from the coach\'s answer, or after = the raw answer rather than the merged week)', async () => {
		model.answers = [{ sessions: coachWeek2 }];
		const record = await act(revise, '2026-12-08', 'test/model', undefined);
		expect(record.outcome).toBe('applied');
		expect(record.change).toEqual(expect.any(String));
		expect(changeFiles()).toEqual([`${record.change}.json`]);
		const change = changeOf(record);
		expect(change.before).toEqual(planWeek2);
		expect(change.after).toEqual(published());
		// why: a revision from Tuesday keeps Monday as it stood, so the published week differs from the model's answer exactly there
		expect(change.after.find((s) => s.date === '2026-12-07')).toEqual(planWeek2.find((s) => s.date === '2026-12-07'));
		expect(change.after.find((s) => s.date === '2026-12-09')?.title).toBe('5 x 800 m');
	});

	it('when the coach already wrote the week, before is the coach\'s week, not the block plan\'s (rules out always diffing against plan/)', async () => {
		mkdirSync('head-coach/weeks', { recursive: true });
		writeFileSync('head-coach/weeks/week-02.json', JSON.stringify(coachWeek2));
		const answer = coachWeek2.map((s) => (s.date === '2026-12-12' ? { ...s, title: 'Long run, shorter' } : s));
		model.answers = [{ sessions: answer }];
		const record = await act(revise, '2026-12-08', 'test/model', undefined);
		const change = changeOf(record);
		expect(change.before).toEqual(coachWeek2);
		expect(change.after).toEqual(published());
		expect(change.after.find((s) => s.date === '2026-12-12')?.title).toBe('Long run, shorter');
	});

	it('a same-day repeat of the same decision gets a -2 suffix and leaves the first file as it was (rules out overwriting the first change)', async () => {
		model.answers = [{ sessions: coachWeek2 }, { sessions: coachWeek2.map((s) => (s.date === '2026-12-12' ? { ...s, title: 'Long run, shorter' } : s)) }];
		const first = await act(revise, '2026-12-08', 'test/model', undefined);
		const firstFile = readFileSync(path.join(tick.changesDir, `${first.change}.json`), 'utf8');
		const second = await act(revise, '2026-12-08', 'test/model', undefined);
		expect(second.change).toBe(`${first.change}-2`);
		expect(readFileSync(path.join(tick.changesDir, `${first.change}.json`), 'utf8')).toBe(firstFile);
		expect(changeOf(second).before).toEqual(changeOf(first).after);
		expect(changeFiles().toSorted()).toEqual([`${first.change}.json`, `${first.change}-2.json`].toSorted());
	});

	it('a weekly write and a revision of the same week on the same day get different names (rules out an id from the date alone)', async () => {
		model.answers = [{ sessions: coachWeek2 }, { sessions: coachWeek2 }];
		const week = await act(writeWeek, '2026-12-04', 'test/model', undefined);
		const days = await act({ ...revise, from: '2026-12-07' }, '2026-12-04', 'test/model', undefined);
		expect(week.change).not.toBe(days.change);
		expect(changeOf(week).before).toEqual(planWeek2);
	});

	it('a decision whose model call fails writes no change file and records no change', async () => {
		model.answers = [new Error('gateway: 503')];
		const record = await act(revise, '2026-12-08', 'test/model', undefined);
		expect(record.outcome).toBe('failed');
		expect(record.change).toBeUndefined();
		expect(changeFiles()).toEqual([]);
	});

	it('a decision whose checks fail writes no change file, records no change, and leaves the week as it was (rules out snapshotting before the checks pass)', async () => {
		model.answers = [{ sessions: coachWeek2 }];
		const record = await act(revise, '2026-12-08', 'test/model', 'exit 1');
		expect(record.outcome).toBe('failed');
		expect(record.change).toBeUndefined();
		expect(changeFiles()).toEqual([]);
		expect(existsSync('head-coach/weeks/week-02.json')).toBe(false);
	});
});

describe('claim (3): the log entry of a failed check names what failed', () => {
	// why: cut from what `pnpm check` really printed on 2026-12-19 for a coach week the app refuses to load, colours included; the passing lines around the failures are repeated to its real length
	const captured = readFileSync(path.join(repo, 'scripts/fixtures/oracle/failed-check.txt'), 'utf8');
	const passing = captured.split('\n').filter((line) => line.includes('✓')).join('\n');
	const padding = `${passing}\n`.repeat(Math.ceil(100_000 / passing.length));
	const firstFailure = 'by default, every file in head-coach/weeks is served in place of its generated week';

	it('the fixture is what it should be: it ends in pnpm\'s own lines, which name nothing (rules out a fixture any tail would pass)', () => {
		expect(captured.trimEnd().slice(-200)).toContain('ELIFECYCLE');
		expect(captured.slice(-500)).not.toContain(firstFailure);
	});

	it('act logs the failing test of a check that printed 200,000 characters, with no colour codes and not pnpm\'s closing lines, in a line short enough to read (rules out the last 500 characters, which named nothing on 2026-12-19, or the first error-like line, which a passing test may print)', async () => {
		writeFileSync('output.txt', `Error: printed by a test that passes\n`.repeat(60) + padding + captured + padding + '[ELIFECYCLE] Command failed with exit code 1.\n');
		model.answers = [{ sessions: coachWeek2 }];
		const record = await act(writeWeek, '2026-12-11', 'fake', 'cat output.txt >&2; exit 1');
		expect(record.outcome).toBe('failed');
		expect(record.error).toContain(firstFailure);
		expect(record.error).not.toContain('ELIFECYCLE');
		expect(record.error).not.toContain(String.fromCharCode(27));
		expect(record.error!.length).toBeLessThan(2_000);
	});

	it.each([
		['typecheck', "/repo/src/lib/a.ts:1:14\nError: Type 'string' is not assignable to type 'number'. \n\n====================================\nsvelte-check found 1 error and 0 warnings in 1 file\n", "Type 'string' is not assignable to type 'number'"],
		['lint', "/repo/src/lib/a.ts\n  1:7  error  'unused' is assigned a value but never used  @typescript-eslint/no-unused-vars\n\n✖ 1 problem (1 error, 0 warnings)\n", "'unused' is assigned a value but never used"],
		['policy', '.github/workflows/canary.yml: runs unattended (schedule 23 */6 * * *, status) and can write (contents)\n', 'canary.yml: runs unattended']
	])('a real %s failure, which comes before any test runs, is named too (rules out reading only a test runner\'s output)', (_, output, named) => {
		expect(failureReason(`${'check-md: ok\n'.repeat(5_000)}${output}[ELIFECYCLE] Command failed with exit code 1.\n[ELIFECYCLE] Command failed with exit code 1.\n`)).toContain(named);
	});
});

describe('claim (2): act takes the tick context as an optional fifth argument, and a smoke run (context.restore) leaves no change behind', () => {
	type ActWithContext = (decision: Decision, today: string, model: string, verify: string | undefined, context?: TickContext) => Promise<DecisionRecord>;
	const actWith: ActWithContext = (...args) => (tick as unknown as { act: ActWithContext }).act(...args);
	const sentRecord = () => (vi.mocked(coach).mock.lastCall?.[0] as { record?: { date: string }[] } | undefined)?.record;
	const records: AnyRecord[] = (JSON.parse(readFileSync(path.join(repo, 'scripts/fixtures/coach-tick/records-2026-12-17.json'), 'utf8')) as object[]).map((r) => ({ ...r, deviceId: 'fixture' }) as AnyRecord);

	it('with no fifth argument the coach is sent an empty record, as on a day before the athlete logged anything (rules out a required context, or a default that reads records from elsewhere)', async () => {
		model.answers = [{ sessions: coachWeek2 }];
		const record = await act(revise, '2026-12-08', 'test/model', undefined);
		expect(record.outcome).toBe('applied');
		expect(sentRecord()).toEqual([]);
		expect(record.recordDays).toBe(0);
	});

	it("with a context, the coach is sent the context's records inside recordWindow for the decision's week (rules out a fifth argument that is accepted but ignored)", async () => {
		model.answers = [{ sessions: coachWeek2 }];
		const record = await actWith(revise, '2026-12-08', 'test/model', undefined, { plan: [], records });
		const sent = sentRecord() ?? [];
		expect(sent.length).toBeGreaterThan(0);
		expect(record.recordDays).toBe(sent.length);
		const window = recordWindow('2026-12-07', 2, '2026-11-30');
		for (const day of sent) expect(day.date >= window.from && day.date <= window.to, day.date).toBe(true);
		expect(sent.map((d) => d.date)).toContain('2026-12-07');
	});

	it('a smoke run with no coach week writes no change file, records no change id, and removes the week it wrote (rules out a smoke run that leaves a change for the app to show)', async () => {
		model.answers = [{ sessions: coachWeek2 }];
		const record = await actWith(revise, '2026-12-08', 'test/model', undefined, { plan: [], records: [], restore: true });
		expect(record.outcome).toBe('applied');
		expect(record).not.toHaveProperty('change');
		expect(changeFiles()).toEqual([]);
		expect(existsSync('head-coach/weeks/week-02.json')).toBe(false);
	});

	it('a smoke run over an existing coach week writes no change file, records no change id, and puts the week back byte for byte (rules out restoring the week but still snapshotting the change)', async () => {
		const existing = `${JSON.stringify(coachWeek2, null, 1)}\n`;
		mkdirSync('head-coach/weeks', { recursive: true });
		writeFileSync('head-coach/weeks/week-02.json', existing);
		model.answers = [{ sessions: planWeek2 }];
		const record = await actWith(writeWeek, '2026-12-04', 'test/model', 'true', { plan: [], records: [], restore: true });
		expect(record.outcome).toBe('applied');
		expect(record).not.toHaveProperty('change');
		expect(changeFiles()).toEqual([]);
		expect(readFileSync('head-coach/weeks/week-02.json', 'utf8')).toBe(existing);
	});

	it('control: the same call without restore does write one change file and records its id (rules out the smoke assertions passing because this harness never writes a change)', async () => {
		model.answers = [{ sessions: coachWeek2 }];
		const record = await actWith(revise, '2026-12-08', 'test/model', undefined, { plan: [], records: [], restore: false });
		expect(record.change).toEqual(expect.any(String));
		expect(changeFiles()).toEqual([`${record.change}.json`]);
	});
});
