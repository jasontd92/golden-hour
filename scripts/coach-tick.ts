import { equipment, type LocationCalendar } from '#lib/domain/locations.ts';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { decide, fingerprint, itemsOf, planWeeks, spentItems, weekOf, type Decision } from '#lib/domain/coach-decide.ts';
import { changeId, type DecisionRecord, type WeekChange } from '#lib/domain/coach-updates.ts';
import { calendarDates } from '#lib/domain/away.ts';
import { isAwayRecord, type AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { planSessions } from '#lib/domain/schedule.ts';
import { blockStart, calendarFile, coach, coachPlanDir, priorWeeks, promptFile, publishedWeek, readCalendar, readDocs, readWeek, weekDays } from './head-coach.ts';
import { liftsAhead, plannedTests, weekMonday, type CoachRequest, type Day } from './head-coach/context.ts';
import { weekDose } from './head-coach/dose.ts';
import type { ServiceTier } from './head-coach/gateway.ts';
import { splitTests, withTestPlaces } from './head-coach/tests.ts';
import { athleteRecord, recordWindow, type RecordDay } from './head-coach/record.ts';
import { appUrl, loadEnv, pullRecords, syncCalendar } from './locations-pull.ts';
import { compactJson, planDir, weekFileName } from './plan-generate.ts';

export const decisionLog = 'head-coach/decisions.jsonl';
export const changesDir = 'head-coach/changes';

// why: chosen by `node scripts/evals/coach-report.ts --label round2` (revisions) and `--label round2b` (weeks, after time trials lost their cap), 2026-12-16: the cheapest models with no invariant failure and properties within noise of the best; Opus scored as well at ten times the cost, past the athlete's $5 a month; re-run the matrix before changing these
export const defaultModels = { 'rewrite-days': 'openai/gpt-6.1-terra', 'rewrite-week': 'openai/gpt-6.1-terra' } as const;

export type { DecisionRecord } from '#lib/domain/coach-updates.ts';

// why: flex is half the standard price for the same answer; latency costs the tick nothing, and a refused flex call falls back to the standard tier
export const tickServiceTier = (env: Record<string, string | undefined> = process.env): ServiceTier | undefined => (env.COACH_SERVICE_TIER === 'standard' ? undefined : 'flex');

// why: the last lines of a failed check are pnpm's own ("ELIFECYCLE"); the lines that name the failure come earlier, and a log without them sends the next person to reproduce the run
export function failureReason(output: string, limit = 1500): string {
	const esc = String.fromCharCode(27);
	const lines = output.replaceAll(new RegExp(`${esc}\\[[0-9;]*m`, 'g'), '').split('\n').map((line) => line.trim()).filter(Boolean);
	const verdicts = lines.filter((line) => /^(FAIL|×|✖)/.test(line));
	const named = [...new Set([...verdicts, ...lines.filter((line) => /\w*Error\b|\berror\b/.test(line))])];
	return (named.length > 0 ? named.join('\n').slice(0, limit) : lines.join('\n').slice(-limit)).trim();
}

export interface TickContext {
	plan: readonly PlanSession[];
	records: readonly AnyRecord[];
	serviceTier?: ServiceTier;
	// why: a smoke run proves the whole path on real infrastructure and then puts the week back, so nothing it wrote can be published
	restore?: boolean;
}

// why: a smoke run needs a model call even on a day with nothing to decide, so it writes next week as the Friday tick would
export function smokeDecision(today: string): Decision {
	const week = Math.min(planWeeks, Math.max(1, weekOf(blockStart, today) + 1));
	const signals: Decision['signals'] = [{ kind: 'nextWeekUnwritten', week }];
	return { action: 'rewrite-week', week, signals, fingerprint: `smoke|${fingerprint('rewrite-week', week, signals)}` };
}

export const readDecisions = (file = decisionLog): DecisionRecord[] =>
	existsSync(file)
		? readFileSync(file, 'utf8')
				.split('\n')
				.filter((line) => line.trim())
				.map((line) => JSON.parse(line) as DecisionRecord)
		: [];

// why: a decision the coach answered never runs again, and one that failed twice stops spending until a person looks at it
export function handledFingerprints(records: readonly DecisionRecord[]): string[] {
	const spent = spentItems(records);
	const handled = records.flatMap((r) => {
		if (r.outcome === 'applied' || spent.has(r.fingerprint)) return [r.fingerprint];
		if (r.action === 'rewrite-days' && itemsOf(r.fingerprint).every((item) => spent.has(item))) return [r.fingerprint];
		// why: what failed twice is done with, even when it was last asked beside something tried only once
		return r.fingerprint.split('|').flatMap((part) => {
			const [kind, list] = part.split(':');
			const done = (list ?? '').split(',').filter((item) => item && itemsOf(`${kind}:${item}`).every((id) => spent.has(id)));
			return done.length > 0 ? [`${kind}:${done.join(',')}`] : [];
		});
	});
	// why: the last entry about a day is the one that stands, so a repeat keeps its latest place
	return [...new Set(handled.toReversed())].toReversed();
}

// why: GitHub starts a scheduled run hours late, so the workflow asks every hour and only a start inside the athlete's night acts: nobody is logging then, and everything told that day is answered at once. A night that has already decided something is done, so a failure waits for the next
export function isNight(timeZone: string | undefined, now = new Date()): boolean {
	const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now));
	return hour < 5;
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

// why: a lift missed in this week must go back into it; one missed the week before may change nothing, and the test week has no place for it
export const liftsToKeep = (decision: Decision, monday: string): string[] =>
	decision.signals.flatMap((s) => (s.kind === 'missedMainLift' ? s.days.filter((d) => d.date >= monday).flatMap((d) => d.lifts as string[]) : []));

// why: a main lift needs a barbell; on the road or off for the rest of the week there is nowhere to keep one, and demanding it would refuse every answer
export function canLift(from: string, days: readonly Day[], record: readonly RecordDay[]): boolean {
	// why: the record, not the decision, knows every day off; one whose session is already gone raises nothing
	const off = new Set(record.filter((d) => d.state === 'off').map((d) => d.date));
	return days.some((d) => d.date >= from && !off.has(d.date) && d.options.some((place) => equipment[place].barbell));
}

const datesSet = (records: readonly AnyRecord[]) => calendarDates(records.filter(isAwayRecord));

// why: a session the coach put where its week's tests need it fits the calendar, or every tick would ask to bring it home; a day still planned at home stays home here
export function decideCalendar(calendar: LocationCalendar, plan: readonly PlanSession[], blockWeek: (week: number) => PlanSession[], records: readonly AnyRecord[] = []): LocationCalendar {
	const placed = plan.flatMap((s) => {
		const options = withTestPlaces(calendar, blockWeek(s.week), weekMonday(blockStart, s.week), datesSet(records))[s.date];
		return s.location !== 'home' && Array.isArray(options) && options.includes(s.location) ? [[s.date, options] as const] : [];
	});
	return { ...calendar, ...Object.fromEntries(placed) };
}

// why: a caller with no record to hand (a test of the publish path) gets an empty one, as on a day before the athlete logged anything
export async function act(decision: Decision, today: string, model: string, verify: string | undefined, context: TickContext = { plan: [], records: [] }): Promise<DecisionRecord> {
	const monday = weekMonday(blockStart, decision.week);
	const block = planWeek(decision.week);
	const calendar = withTestPlaces(readCalendar(), block, monday, datesSet(context.records));
	// why: the coach sees what the athlete logged over the weeks it is shown, and any time off already set in the week it writes
	const record = athleteRecord({ plan: context.plan, records: context.records, today, ...recordWindow(monday, decision.week, blockStart) });
	const base = { week: decision.week, monday, days: weekDays(monday, calendar), prior: priorWeeks(coachPlanDir, decision.week), record };
	const current = currentWeek(decision.week);
	// why: the block plan is the record of which tests a week holds, so a revision restores any the coach lost before, and demands only those still ahead of the change
	const from = decision.action === 'rewrite-days' ? decision.from : monday;
	const off = new Set(record.filter((d) => d.state === 'off').map((d) => d.date));
	const { held: tests, unheld: unheldTests } = splitTests(plannedTests(block, from), base.days.filter((d) => d.date >= from && !off.has(d.date)));
	const request: CoachRequest =
		decision.action === 'rewrite-days'
			? { ...base, mode: 'revise', current, from: decision.from, tests, unheldTests, keepLifts: canLift(decision.from, base.days, record) ? liftsAhead(current, decision.from, liftsToKeep(decision, monday)) : [], note: decision.note }
			: { ...base, mode: 'write', tests, unheldTests, ...(decision.note ? { note: decision.note } : {}) };
	const logged = { at: new Date().toISOString(), today, fingerprint: decision.fingerprint, action: decision.action, week: decision.week, ...(decision.action === 'rewrite-days' ? { from: decision.from } : {}), signals: decision.signals, model, recordDays: record.length, ...(unheldTests.length > 0 ? { testsLeftOut: unheldTests.flatMap((t) => t.ids) } : {}) };
	try {
		const run = await coach(request, readDocs('.'), calendar, model, promptFile, context.serviceTier ? { serviceTier: context.serviceTier } : {});
		const tier = run.serviceTier ? { serviceTier: run.serviceTier } : {};
		const week = PlanWeek.parse(publishedWeek(request, run.sessions));
		const file = path.join(coachPlanDir, weekFileName(decision.week));
		const before = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
		mkdirSync(coachPlanDir, { recursive: true });
		writeFileSync(file, `${compactJson(week)}\n`);
		// why: the week goes live on push, so it must pass every check CI would run; on failure the old week stays and the cost is still recorded
		const checked = verify ? spawnSync(verify, { shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }) : undefined;
		const putBack = () => (before === undefined ? rmSync(file) : writeFileSync(file, before));
		if (checked && checked.status !== 0) {
			console.error(`${checked.stdout}${checked.stderr}`);
			putBack();
			return { ...logged, ...tier, outcome: 'failed', costUsd: run.costUsd, seconds: run.seconds, attempts: run.attempts, error: `checks failed: ${failureReason(`${checked.stdout}${checked.stderr}`)}` };
		}
		// why: a smoke run puts the week back, so it leaves no change for the app to show either
		if (context.restore) {
			putBack();
			return { ...logged, ...tier, outcome: 'applied', costUsd: run.costUsd, seconds: run.seconds, attempts: run.attempts, dose: weekDose(week) };
		}
		// why: the app shows the athlete exactly what this decision changed, so the week before and after are kept; the live week file is overwritten by the next decision
		const id = changeId(today, decision.action, decision.week);
		let change = id;
		for (let n = 2; existsSync(path.join(changesDir, `${change}.json`)); n++) change = `${id}-${n}`;
		const snapshot: WeekChange = { before: current, after: week };
		mkdirSync(changesDir, { recursive: true });
		writeFileSync(path.join(changesDir, `${change}.json`), `${compactJson(snapshot)}\n`);
		return { ...logged, ...tier, outcome: 'applied', costUsd: run.costUsd, seconds: run.seconds, attempts: run.attempts, dose: weekDose(week), change };
	} catch (error) {
		const spent = error as { costUsd?: number; seconds?: number; attempts?: number };
		return { ...logged, outcome: 'failed', costUsd: spent.costUsd ?? 0, seconds: spent.seconds ?? 0, ...(spent.attempts !== undefined ? { attempts: spent.attempts } : {}), error: error instanceof Error ? error.message.slice(0, 500) : String(error) };
	}
}

if (import.meta.main) {
	const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false }, smoke: { type: 'boolean', default: false }, nightly: { type: 'boolean', default: false }, today: { type: 'string' }, verify: { type: 'string' } } });
	loadEnv();
	const token = process.env.SYNC_TOKEN;
	if (!token) throw new Error('SYNC_TOKEN is not set');
	const today = values.today ?? localDate(process.env.ATHLETE_TZ);
	if (values.nightly && (!isNight(process.env.ATHLETE_TZ) || readDecisions().some((d) => d.today === today))) {
		console.log(`nothing to do: ${isNight(process.env.ATHLETE_TZ) ? 'tonight is already decided' : 'it is not night for the athlete'}`);
		process.exit(0);
	}
	const pulled = await syncCalendar(calendarFile);
	if (!pulled.written) throw new Error(`locations not pulled: ${pulled.reason}`);
	const records: AnyRecord[] = await pullRecords(process.env.GOLDEN_HOUR_URL ?? appUrl, token);
	const { plan, coachWeeks } = readLivePlan();
	const decisions = decide({ today, blockStart, plan, coachWeeks, records, calendar: decideCalendar(readCalendar(), plan, planWeek, records), handled: handledFingerprints(readDecisions()) });
	const smoke = values.smoke && !values['dry-run'];
	const todo = smoke && decisions.length === 0 ? [smokeDecision(today)] : decisions;
	if (values['dry-run'] || todo.length === 0) {
		console.log(JSON.stringify({ today, decisions }, null, 2));
		process.exit(0);
	}
	const results: DecisionRecord[] = [];
	for (const decision of todo) {
		const model = process.env[`COACH_MODEL_${decision.action.replace('-', '_').toUpperCase()}`] ?? defaultModels[decision.action];
		const result = await act(decision, today, model, values.verify, { plan, records, serviceTier: tickServiceTier(), restore: smoke });
		// why: a smoke run's answer is never applied, so it must not mark its decision handled
		if (!smoke) appendFileSync(decisionLog, `${JSON.stringify(result)}\n`);
		results.push(result);
	}
	console.log(JSON.stringify({ today, smoke, results: results.map(({ fingerprint, outcome, model, serviceTier, recordDays, attempts, costUsd, seconds, error }) => ({ fingerprint, outcome, model, serviceTier, recordDays, attempts, costUsd, seconds, error })) }, null, 2));
	process.exitCode = results.some((r) => r.outcome === 'failed') ? 1 : 0;
}
