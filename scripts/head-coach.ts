import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { LocationCalendar, calendarProblems, equipmentProblems, optionsFor } from '#lib/domain/locations.ts';
import { holdProblems, PlanWeek, restProblems, sessionRpeProblems, type PlanSession } from '#lib/domain/plan.ts';
import { servePlan } from '#lib/domain/serve-plan.ts';
import { addDays, buildMessage, coachNames, liftsOf, timeTrials, outputSchema, plannedTests, stamp, weekMonday, type CoachDocs, type CoachRequest, type PlannedTest } from './head-coach/context.ts';
import { implausibleLoads, weekDose } from './head-coach/dose.ts';
import { runGateway, viaGateway, type GatewayOptions } from './head-coach/gateway.ts';
import { splitTests, testLabelProblems, withTestPlaces } from './head-coach/tests.ts';
import { compactJson, planDir, weekFileName } from './plan-generate.ts';

export const blockStart = '2026-11-30';
export const evolution = 5;
export const coachPlanDir = 'head-coach/weeks';
export const calendarFile = 'head-coach/locations.json';

export const readCalendar = (file = calendarFile): LocationCalendar =>
	existsSync(file) ? LocationCalendar.parse(JSON.parse(readFileSync(file, 'utf8'))) : {};

export const weekDays = (monday: string, calendar: LocationCalendar) =>
	[0, 1, 2, 3, 4, 5].map((n) => addDays(monday, n)).map((date) => ({ date, options: optionsFor(calendar, date) }));

// why: a capped time trial would offer "Hit the cap" on a timed run, which the app's tests forbid, so the coach retries instead of failing the publish check

export function timeTrialCapProblems(session: PlanSession): string[] {
	const tests = session.tests ?? [];
	if (tests.length === 0 || !tests.every((t) => (timeTrials as readonly string[]).includes(t))) return [];
	const capped = session.blocks.flatMap((b) => b.prescriptions).some((p) => p.kind === 'forTime' && p.timeCapMinutes !== undefined);
	return capped ? [`${session.date} ${session.title}: ${tests.join(', ')} is a time trial; remove timeCapMinutes`] : [];
}

export function validationProblems(sessions: PlanSession[], calendar: LocationCalendar): string[] {
	return [...implausibleLoads(sessions), ...calendarProblems(sessions, calendar), ...sessions.flatMap(equipmentProblems), ...sessions.flatMap(restProblems), ...sessions.flatMap(holdProblems), ...sessions.flatMap(sessionRpeProblems), ...sessions.flatMap(timeTrialCapProblems)];
}
// why: a week that loses a planned test would publish a plain session where the athlete's benchmark should be, so it fails validation and the model retries
export function testProblems(tests: readonly PlannedTest[], sessions: readonly PlanSession[]): string[] {
	const written = new Set(sessions.flatMap((s) => s.tests ?? []));
	return tests.flatMap((t) => t.ids.filter((id) => !written.has(id)).map((id) => `${t.date} ${t.title}: test "${id}" is missing; keep it, with "tests" set to ["${id}"]`));
}

// why: an empty answer means every day ahead is off, where no lift can be kept
export function liftProblems(keepLifts: readonly string[], sessions: readonly PlanSession[]): string[] {
	if (sessions.length === 0) return [];
	const written = new Set(sessions.flatMap(liftsOf));
	return keepLifts.filter((lift) => !written.has(lift)).map((lift) => `main lift ${lift} is missing; keep it as percentSets on one of the days you return`);
}

export const promptFile = 'prompts/head-coach.md';

export interface ClaudeResult {
	output: unknown;
	costUsd: number;
	seconds: number;
	serviceTier?: string;
}

export type SystemPrompt = { file: string } | { text: string };

export function runClaude(message: string, system: SystemPrompt, schema: object, model: string): ClaudeResult {
	const started = Date.now();
	const run = spawnSync(
		'claude',
		[
			'-p',
			'--model',
			model,
			'--output-format',
			'json',
			'--json-schema',
			JSON.stringify(schema),
			...('file' in system ? ['--system-prompt-file', system.file] : ['--system-prompt', system.text]),
			'--tools',
			'',
			'--no-session-persistence'
		],
		{ input: message, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 20 * 60_000 }
	);
	if (run.status !== 0) throw new Error(`claude exited ${run.status}: ${run.stderr || run.stdout}`);
	const result = JSON.parse(run.stdout) as { structured_output?: unknown; total_cost_usd?: number; is_error?: boolean; result?: string };
	if (result.is_error || result.structured_output === undefined) throw new Error(`claude returned no structured output: ${result.result ?? ''}`);
	return { output: result.structured_output, costUsd: result.total_cost_usd ?? 0, seconds: (Date.now() - started) / 1000 };
}

// why: one entry point for every model; a provider/model id goes through the AI Gateway, a bare alias through the local claude CLI
export async function runModel(message: string, system: SystemPrompt, schema: object, model: string, options: GatewayOptions = {}): Promise<ClaudeResult> {
	if (!viaGateway(model)) return runClaude(message, system, schema, model);
	const text = 'file' in system ? readFileSync(system.file, 'utf8') : system.text;
	return runGateway(message, text, schema, model, false, options);
}

export function readDocs(root: string, options: { brief?: string; extra?: string } = {}): CoachDocs {
	const read = (file: string) => readFileSync(path.resolve(root, file), 'utf8');
	return {
		athlete: read(options.brief ?? 'team/athlete.md'),
		current: read('team/head-coach/current.md'),
		profiles: Object.fromEntries(coachNames.map((name) => [name, read(`profiles/${name}.md`)])),
		...(options.extra ? { extra: read(options.extra) } : {})
	};
}

export function readWeek(file: string): PlanSession[] {
	return PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
}

const weeksIn = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((name) => /^week-\d+\.json$/.test(name)).map((name) => readWeek(path.join(dir, name))) : []);

// why: a revision keeps the days before its change whatever the model returns, so only the days from it on are the coach's answer
const answered = (request: CoachRequest, sessions: PlanSession[]) => (request.mode === 'revise' && request.from ? sessions.filter((s) => s.date >= request.from!) : sessions);

export const publishedWeek = (request: CoachRequest, sessions: PlanSession[]): PlanSession[] =>
	request.mode === 'revise' ? mergeRevision(request.current, answered(request, sessions), request.from) : sessions;

// why: judged as the app would serve it, among every other live week, so the model hears now what the app's build would refuse later
export function publishProblems(request: CoachRequest, sessions: PlanSession[]): string[] {
	const week = PlanWeek.safeParse(publishedWeek(request, sessions));
	if (!week.success) return [week.error.message];
	return servePlan(weeksIn(planDir), [...weeksIn(coachPlanDir).filter((w) => w[0]?.week !== request.week), week.data]).problems;
}

export function priorWeeks(dir: string, week: number, keep = 3): PlanSession[][] {
	const weeks: PlanSession[][] = [];
	for (let n = Math.max(1, week - keep); n < week; n++) {
		const file = [path.join(dir, weekFileName(n)), path.join('plan', weekFileName(n))].find((f) => existsSync(f));
		if (file) weeks.push(readWeek(file));
	}
	return weeks;
}

export interface CoachRun {
	sessions: PlanSession[];
	costUsd: number;
	seconds: number;
	attempts: number;
	serviceTier?: string;
}

// why: options.serviceTier is chosen by the caller; evals leave it out so their costs stay comparable round to round
export async function coach(request: CoachRequest, docs: CoachDocs, calendar: LocationCalendar, model: string, system = promptFile, options: GatewayOptions = {}): Promise<CoachRun> {
	const schema = outputSchema(JSON.parse(readFileSync('schemas/plan-week.json', 'utf8')) as Record<string, unknown>);
	let message = buildMessage(request, docs);
	let costUsd = 0;
	let seconds = 0;
	for (let attempt = 1; attempt <= 2; attempt++) {
		let result: ClaudeResult;
		try {
			result = await runModel(message, { file: system }, schema, model, options);
		} catch (error) {
			const spent = error as { costUsd?: number; modelFault?: boolean; message?: string };
			costUsd += spent.costUsd ?? 0;
			if (!spent.modelFault) throw Object.assign(error as Error, { costUsd, seconds, attempts: attempt - 1 });
			message += `\n\nYour last answer failed: ${spent.message ?? ''}\nReturn the week as one JSON object.`;
			continue;
		}
		costUsd += result.costUsd;
		seconds += result.seconds;
		const sessions = (result.output as { sessions?: unknown }).sessions;
		const raw = Array.isArray(sessions) ? sessions : [];
		const parsed = PlanWeek.safeParse(stamp(evolution, raw));
		// why: a test or lift moved onto a day already behind the athlete is lost and must not count as kept, and a fault on such a day is thrown away with it
		const ahead = parsed.success ? answered(request, parsed.data) : [];
		const problems = parsed.success ? [...new Set([...validationProblems(ahead, calendar), ...testProblems(request.tests ?? [], ahead), ...testLabelProblems(ahead), ...liftProblems(request.keepLifts ?? [], ahead), ...publishProblems(request, parsed.data)])] : [parsed.error.message];
		if (parsed.success && problems.length === 0) return { sessions: parsed.data, costUsd, seconds, attempts: attempt, ...(result.serviceTier ? { serviceTier: result.serviceTier } : {}) };
		message += `\n\nYour last answer failed validation:\n${problems.join('\n')}\nReturn the corrected week.`;
	}
	// why: a failed run still cost money; evals count it against the model that failed
	throw Object.assign(new Error('head coach output failed validation twice'), { costUsd, seconds, attempts: 2 });
}

// why: a revision replaces every day from the change on; a day the coach left empty (time off) must not keep its old session
export function mergeRevision(current: PlanSession[], revised: PlanSession[], changeFrom?: string): PlanSession[] {
	const from = changeFrom ?? revised.map((s) => s.date).sort()[0];
	if (from === undefined) throw new Error('revision returned no sessions');
	return [...current.filter((s) => s.date < from), ...revised].sort((a, b) => a.date.localeCompare(b.date));
}

if (import.meta.main) {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			week: { type: 'string' },
			note: { type: 'string' },
			model: { type: 'string', default: 'opus' },
			out: { type: 'string', default: coachPlanDir },
			brief: { type: 'string' },
			extra: { type: 'string' },
			system: { type: 'string', default: promptFile }
		}
	});
	const mode = positionals[0];
	const week = Number(values.week);
	if ((mode !== 'write' && mode !== 'revise') || !Number.isInteger(week) || week < 1) {
		console.error('usage: pnpm head-coach write --week N [--note text] | pnpm head-coach revise --week N --note text');
		process.exit(2);
	}
	const monday = weekMonday(blockStart, week);
	// why: the coach plans from where the athlete said they will be in the app; a failed pull stops here rather than plan a trip at home
	const { loadEnv, syncCalendar } = await import('./locations-pull.ts');
	loadEnv();
	const pulled = await syncCalendar(calendarFile);
	if (!pulled.written) console.error(`head-coach: locations not pulled: ${pulled.reason}`);
	const planFile = path.join('plan', weekFileName(week));
	const calendar = withTestPlaces(readCalendar(), existsSync(planFile) ? readWeek(planFile) : [], monday, pulled.covered ?? []);
	const base = { week, monday, days: weekDays(monday, calendar), prior: priorWeeks(values.out, week) };
	const file = path.join(values.out, weekFileName(week));
	const current = [file, path.join('plan', weekFileName(week))].find((f) => existsSync(f));
	const currentSessions = current ? readWeek(current) : [];
	const planned = mode === 'revise' ? currentSessions : existsSync(planFile) ? readWeek(planFile) : [];
	const { held: tests, unheld: unheldTests } = splitTests(plannedTests(planned), base.days);
	const request: CoachRequest =
		mode === 'write'
			? { ...base, mode, tests, unheldTests, ...(values.note ? { note: values.note } : {}) }
			: { ...base, mode, current: currentSessions, tests, unheldTests, note: values.note ?? '' };
	const docs = readDocs('.', { ...(values.brief ? { brief: values.brief } : {}), ...(values.extra ? { extra: values.extra } : {}) });
	const run = await coach(request, docs, calendar, values.model, values.system);
	const sessions = publishedWeek(request, run.sessions);
	mkdirSync(values.out, { recursive: true });
	writeFileSync(file, `${compactJson(PlanWeek.parse(sessions))}\n`);
	console.log(JSON.stringify({ file, costUsd: run.costUsd, seconds: run.seconds, attempts: run.attempts, dose: weekDose(sessions) }, null, 2));
}
