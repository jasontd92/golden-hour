import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { withAway, type AwayRecord } from '#lib/domain/away.ts';
import { addDays } from '#lib/domain/calendar.ts';
import { decide } from '#lib/domain/coach-decide.ts';
import type { DecisionRecord } from '#lib/domain/coach-updates.ts';
import { isTimeOffRecord, type AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, type Location, type PlanSession } from '#lib/domain/plan.ts';
import { timeOffOn } from '#lib/domain/time-off.ts';
import { act, actOutline, decideCalendar, endedOutline, handledFingerprints, readLivePlan } from '../coach-tick.ts';
import { decideOutline, weekWithMoves, type OutlineDecision, type OutlineInput } from '../head-coach/outline.ts';
import { judge } from './coach-stand-in.ts';

// why: whole nights of the tick over the frozen block plan, in the command's own order: what ended is logged, the weeks to write are decided, the outline is answered, then each week is written from the files and the log the last answer left. A spec that uses these replaces the gateway with coach-stand-in.ts
const repo = process.cwd();
export const blockStart = '2026-11-30';
export const weekNumbers = Array.from({ length: 13 }, (_, i) => i + 1);
export const weekFile = (n: number) => `week-${String(n).padStart(2, '0')}.json`;
export const block = new Map(weekNumbers.map((n) => [n, PlanWeek.parse(JSON.parse(readFileSync(path.join(repo, 'e2e/fixtures/plan', weekFile(n)), 'utf8')))]));
export const blockWeek = (n: number) => block.get(n) ?? [];
export const mondayOf = (n: number) => addDays(blockStart, (n - 1) * 7);
export const dayOf = (n: number, i: number) => addDays(mondayOf(n), i);

let serial = 0;
export const stamp = () => ({ id: `01a2a000-0000-7000-8000-${String(++serial).padStart(12, '0')}`, loggedAt: '2026-12-01T00:00:00.000Z', deviceId: 'fixture', revision: 1 });
export const saved = (date: string) => ({ kind: 'session', sessionDate: date, ...stamp() }) as AnyRecord;
export const stay = (from: string, to: string, place: Location, loggedAt = '2026-12-01T00:00:00.000Z'): AwayRecord => ({ kind: 'away', from, to, place, ...stamp(), loggedAt });

export type Kind = Location | 'off';
export const daysAs = (from: string, to: string, kind: Kind, loggedAt = '2026-12-01T00:00:00.000Z'): AnyRecord => (kind === 'off' ? ({ kind: 'timeOff', from, to, reason: 'unavailable', ...stamp(), loggedAt } as AnyRecord) : stay(from, to, kind, loggedAt));
export const inTheEvening = (date: string) => `${date}T18:00:00.000Z`;

export function makeScratch(): string {
	const scratch = mkdtempSync(path.join(tmpdir(), 'coach-nights-'));
	for (const dir of ['prompts', 'schemas', 'team/head-coach', 'profiles']) mkdirSync(path.join(scratch, dir), { recursive: true });
	for (const name of ['team/athlete', 'team/head-coach/current', 'prompts/head-coach', ...['wendler', 'nick-bare', 'glassman-crossfit', 'seiler', 'first-running-frequency', 'hinshaw'].map((c) => `profiles/${c}`)]) writeFileSync(path.join(scratch, `${name}.md`), 'fixture');
	writeFileSync(path.join(scratch, 'schemas/plan-week.json'), readFileSync(path.join(repo, 'schemas/plan-week.json')));
	return scratch;
}

const parsed = new Map<string, PlanSession[]>();
const parseWeek = (text: string) => {
	const week = parsed.get(text) ?? PlanWeek.parse(JSON.parse(text));
	parsed.set(text, week);
	return week;
};
export const writtenWeeks = () => new Map(readdirSync('head-coach/weeks').map((name) => parseWeek(readFileSync(`head-coach/weeks/${name}`, 'utf8'))).map((w) => [w[0]!.week, w] as const));

// why: every session behind today was trained, except on a day marked off, which an app day cannot be as well
export function withTraining(today: string, records: readonly AnyRecord[]): AnyRecord[] {
	const written = writtenWeeks();
	const behind = weekNumbers.flatMap((w) => written.get(w) ?? blockWeek(w)).filter((s) => s.date < today);
	return [...records, ...behind.filter((s) => !timeOffOn(records.filter(isTimeOffRecord), s.date)).map((s) => saved(s.date))];
}

export function startBlock(written: number) {
	for (const dir of ['plan', 'head-coach']) rmSync(dir, { recursive: true, force: true });
	for (const dir of ['plan', 'head-coach/weeks']) mkdirSync(dir, { recursive: true });
	for (const w of weekNumbers) writeFileSync(`plan/${weekFile(w)}`, JSON.stringify(block.get(w)));
	for (const w of weekNumbers.slice(0, written)) writeFileSync(`head-coach/weeks/${weekFile(w)}`, JSON.stringify(block.get(w)));
}

export function inputOn(today: string, records: readonly AnyRecord[], log: readonly DecisionRecord[]): OutlineInput {
	const calendar = withAway({}, records.filter((r): r is AwayRecord => 'kind' in r && r.kind === 'away'));
	writeFileSync('head-coach/locations.json', JSON.stringify(calendar));
	return { today, blockStart, block: blockWeek, written: writtenWeeks(), calendar, records, decisions: log };
}

export interface Answered {
	decision: OutlineDecision;
	record: DecisionRecord;
	tries: number;
}
export async function askOutline(today: string, records: readonly AnyRecord[], log: readonly DecisionRecord[] = []): Promise<Answered | undefined> {
	const input = inputOn(today, records, log);
	const decision = decideOutline(input);
	if (!decision) return undefined;
	judge.outlines = [];
	const record = await actOutline(decision, input, readLivePlan().plan, 'test/judge');
	return { decision, record, tries: judge.outlines.length };
}

export async function night(today: string, records: readonly AnyRecord[], log: DecisionRecord[]): Promise<{ outline?: Answered; tries: number[] }> {
	const ended = endedOutline(inputOn(today, records, log));
	if (ended) log.push(ended);
	const input = inputOn(today, records, log);
	const { plan, coachWeeks } = readLivePlan();
	const decisions = decide({ today, blockStart, plan, coachWeeks, records, calendar: decideCalendar(input.calendar, plan, (w) => weekWithMoves(input, w), records), handled: handledFingerprints(log) });
	const outline = await askOutline(today, records, log);
	if (outline) log.push(outline.record);
	const tries = outline ? [outline.tries] : [];
	for (const d of decisions) {
		judge.sent = [];
		log.push(await act(d, today, 'test/judge', undefined, { plan, records, decisions: log }));
		tries.push(judge.sent.length);
	}
	return { ...(outline ? { outline } : {}), tries };
}
