import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { decide, type Decision } from '#lib/domain/coach-decide.ts';
import { changeId, type DecisionRecord, type WeekChange } from '#lib/domain/coach-updates.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { planSessions } from '#lib/domain/schedule.ts';
import { blockStart, calendarFile, coach, coachPlanDir, mergeRevision, priorWeeks, readCalendar, readDocs, readWeek, weekDays } from './head-coach.ts';
import { liftsAhead, plannedTests, weekMonday, type CoachRequest } from './head-coach/context.ts';
import { weekDose } from './head-coach/dose.ts';
import { appUrl, loadEnv, pullRecords, syncCalendar } from './locations-pull.ts';
import { compactJson, planDir, weekFileName } from './plan-generate.ts';

export const decisionLog = 'head-coach/decisions.jsonl';
export const changesDir = 'head-coach/changes';

// why: chosen by `node scripts/evals/coach-report.ts --label round2` (revisions) and `--label round2b` (weeks, after time trials lost their cap), 2026-12-16: the cheapest models with no invariant failure and properties within noise of the best; Opus scored as well at ten times the cost, past the athlete's $5 a month; re-run the matrix before changing these
export const defaultModels = { 'rewrite-days': 'openai/gpt-6.1-terra', 'rewrite-week': 'openai/gpt-6.1-terra' } as const;

export type { DecisionRecord } from '#lib/domain/coach-updates.ts';

export const readDecisions = (file = decisionLog): DecisionRecord[] =>
	existsSync(file)
		? readFileSync(file, 'utf8')
				.split('\n')
				.filter((line) => line.trim())
				.map((line) => JSON.parse(line) as DecisionRecord)
		: [];

// why: a decision the coach answered never runs again, and one that failed twice stops spending until a person looks at it
export function handledFingerprints(records: readonly DecisionRecord[]): string[] {
	const failures = new Map<string, number>();
	for (const r of records) if (r.outcome === 'failed') failures.set(r.fingerprint, (failures.get(r.fingerprint) ?? 0) + 1);
	return [...new Set([...records.filter((r) => r.outcome === 'applied').map((r) => r.fingerprint), ...[...failures].filter(([, n]) => n >= 2).map(([f]) => f)])];
}

export const localDate = (timeZone: string | undefined, now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

const weekFiles = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((name) => /^week-\d+\.json$/.test(name)) : []);

export function readLivePlan(): { plan: PlanSession[]; coachWeeks: number[] } {
	const coachWeeks = weekFiles(coachPlanDir).map((name) => readWeek(path.join(coachPlanDir, name)));
	const written = coachWeeks.map((w) => w[0]?.week).filter((w): w is number => w !== undefined);
	const planned = weekFiles(planDir)
		.map((name) => readWeek(path.join(planDir, name)))
		.filter((w) => !written.includes(w[0]?.week ?? 0));
	return { plan: planSessions([...planned, ...coachWeeks]), coachWeeks: written };
}

const planWeek = (week: number): PlanSession[] => {
	const file = path.join(planDir, weekFileName(week));
	return existsSync(file) ? readWeek(file) : [];
};

const currentWeek = (week: number): PlanSession[] => {
	const file = [path.join(coachPlanDir, weekFileName(week)), path.join(planDir, weekFileName(week))].find((f) => existsSync(f));
	return file ? readWeek(file) : [];
};

const missedLifts = (decision: Decision): string[] => decision.signals.flatMap((s) => (s.kind === 'missedMainLift' ? s.days.flatMap((d) => d.lifts as string[]) : []));

export async function act(decision: Decision, today: string, model: string, verify: string | undefined): Promise<DecisionRecord> {
	const calendar = readCalendar();
	const monday = weekMonday(blockStart, decision.week);
	const base = { week: decision.week, monday, days: weekDays(monday, calendar), prior: priorWeeks(coachPlanDir, decision.week) };
	const current = currentWeek(decision.week);
	// why: the block plan is the record of which tests a week holds, so a revision restores any the coach lost before, and demands only those still ahead of the change
	const request: CoachRequest =
		decision.action === 'rewrite-days'
			? { ...base, mode: 'revise', current, from: decision.from, tests: plannedTests(planWeek(decision.week), decision.from), keepLifts: liftsAhead(current, decision.from, missedLifts(decision)), note: decision.note }
			: { ...base, mode: 'write', tests: plannedTests(planWeek(decision.week)) };
	const record = { at: new Date().toISOString(), today, fingerprint: decision.fingerprint, action: decision.action, week: decision.week, ...(decision.action === 'rewrite-days' ? { from: decision.from } : {}), signals: decision.signals, model };
	try {
		const run = await coach(request, readDocs('.'), calendar, model);
		// why: a revision never rewrites a day already behind the athlete, whatever the model returns
		const sessions = decision.action === 'rewrite-days' ? mergeRevision(current, run.sessions.filter((s) => s.date >= decision.from), decision.from) : run.sessions;
		const week = PlanWeek.parse(sessions);
		const file = path.join(coachPlanDir, weekFileName(decision.week));
		const before = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
		mkdirSync(coachPlanDir, { recursive: true });
		writeFileSync(file, `${compactJson(week)}\n`);
		// why: the week goes live on push, so it must pass every check CI would run; on failure the old week stays and the cost is still recorded
		const checked = verify ? spawnSync(verify, { shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }) : undefined;
		if (checked && checked.status !== 0) {
			if (before === undefined) rmSync(file);
			else writeFileSync(file, before);
			return { ...record, outcome: 'failed', costUsd: run.costUsd, seconds: run.seconds, attempts: run.attempts, error: `checks failed: ${`${checked.stdout}${checked.stderr}`.slice(-500)}` };
		}
		// why: the app shows the athlete exactly what this decision changed, so the week before and after are kept; the live week file is overwritten by the next decision
		const id = changeId(today, decision.action, decision.week);
		let change = id;
		for (let n = 2; existsSync(path.join(changesDir, `${change}.json`)); n++) change = `${id}-${n}`;
		const snapshot: WeekChange = { before: current, after: week };
		mkdirSync(changesDir, { recursive: true });
		writeFileSync(path.join(changesDir, `${change}.json`), `${compactJson(snapshot)}\n`);
		return { ...record, outcome: 'applied', costUsd: run.costUsd, seconds: run.seconds, attempts: run.attempts, dose: weekDose(week), change };
	} catch (error) {
		return { ...record, outcome: 'failed', costUsd: 0, seconds: 0, error: error instanceof Error ? error.message.slice(0, 500) : String(error) };
	}
}

if (import.meta.main) {
	const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false }, today: { type: 'string' }, verify: { type: 'string' } } });
	loadEnv();
	const token = process.env.SYNC_TOKEN;
	if (!token) throw new Error('SYNC_TOKEN is not set');
	const today = values.today ?? localDate(process.env.ATHLETE_TZ);
	const pulled = await syncCalendar(calendarFile);
	if (!pulled.written) throw new Error(`locations not pulled: ${pulled.reason}`);
	const records: AnyRecord[] = await pullRecords(process.env.GOLDEN_HOUR_URL ?? appUrl, token);
	const { plan, coachWeeks } = readLivePlan();
	const decisions = decide({ today, blockStart, plan, coachWeeks, records, calendar: readCalendar(), handled: handledFingerprints(readDecisions()) });
	if (values['dry-run'] || decisions.length === 0) {
		console.log(JSON.stringify({ today, decisions }, null, 2));
		process.exit(0);
	}
	const results: DecisionRecord[] = [];
	for (const decision of decisions) {
		const model = process.env[`COACH_MODEL_${decision.action.replace('-', '_').toUpperCase()}`] ?? defaultModels[decision.action];
		const result = await act(decision, today, model, values.verify);
		appendFileSync(decisionLog, `${JSON.stringify(result)}\n`);
		results.push(result);
	}
	console.log(JSON.stringify({ today, results: results.map(({ fingerprint, outcome, model, costUsd, error }) => ({ fingerprint, outcome, model, costUsd, error })) }, null, 2));
	process.exitCode = results.some((r) => r.outcome === 'failed') ? 1 : 0;
}
