import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { LogRecord, SessionRecord, type DayLog } from '#lib/domain/log.ts';
import { PlanSession, PlanWeek } from '#lib/domain/plan.ts';
import SessionView from './SessionView.svelte';

// why: three days of the coach's real week 5 (rehearsal of 2026-12-25), the first to write a warm-up as text plus sets
const week = PlanWeek.parse(JSON.parse(readFileSync('scripts/fixtures/coach-rehearsal-2026-12-25/week-05-warm-up-sets.json', 'utf8')));
const cooledDown = PlanSession.parse({
	...week[0]!,
	blocks: week[0]!.blocks.map((b) => (b.kind === 'cooldown' ? { ...b, restSeconds: 30, prescriptions: [...b.prescriptions, week[0]!.blocks[0]!.prescriptions[1]!] } : b))
});

const stamp = (n: number, session: PlanSession) => ({ id: `01938a5e-0000-7000-8000-${String(n).padStart(12, '0')}`, sessionDate: session.date, loggedAt: `${session.date}T17:00:00.000Z`, deviceId: 'device-1', revision: 1 });
const squat = (session: PlanSession) => LogRecord.parse({ ...stamp(1, session), blockIndex: 1, prescriptionIndex: 0, setIndex: 0, movement: 'back_squat', reps: 5, load: 145 });
const saved = (session: PlanSession) => SessionRecord.parse({ ...stamp(2, session), kind: 'session', rpe: 7 });

function rows(session: PlanSession, log: DayLog): string[] {
	const props = { session, dayLabel: 'Today', log, today: session.date, markDone: () => Promise.resolve([]), undoMark: () => Promise.resolve() };
	return render(SessionView, { props }).body.replaceAll(/<!--[\s\S]*?-->/g, '').split('<div class="rule')[0]!.split('class="block-row').slice(1);
}
const summary = (row: string) => /<summary[^>]*>([\s\S]*?)<\/summary>/.exec(row)![1]!;
const lines = (row: string) => [...row.matchAll(/<p class="[^"]*">([\s\S]*?)<\/p>/g)].map((m) => m[1]!.replaceAll(/<[^>]*>/g, '').trim());

const cases: [string, PlanSession, 'warmup' | 'cooldown'][] = [
	...week.map((s): [string, PlanSession, 'warmup'] => [`${s.date} warm-up`, s, 'warmup']),
	['Monday with the box jumps in the cool-down', cooledDown, 'cooldown']
];

describe('claim: Today still shows what to do in a warm-up or cool-down written with sets', () => {
	it.each(cases)('%s: its text, then the box jumps with their sets, reps and box, then the rest, before and after the save (rules out hiding the sets with the logging)', (_, session, kind) => {
		const i = session.blocks.findIndex((b) => b.kind === kind);
		const text = session.blocks[i]!.prescriptions[0]!;
		for (const session_ of [undefined, saved(session)]) {
			expect(lines(rows(session, { sets: [], session: session_ })[i]!)).toEqual([text.kind === 'freeText' ? text.text : '', 'Box jumps 4 × 3 · 20-inch box; step down', '30 s rest']);
		}
	});
});

describe('claim: Today does not count its sets as unlogged work', () => {
	it.each(cases)('%s: minutes and no count while the session is under way, done once it is saved, and never "Mark done", which the work still offers (rules out "0/4", or minutes left on a finished day)', (_, session, kind) => {
		const i = session.blocks.findIndex((b) => b.kind === kind);
		const underWay = rows(session, { sets: [squat(session)], session: undefined });
		expect(summary(underWay[i]!)).toMatch(new RegExp(`class="minutes[^"]*">${session.blocks[i]!.minutes}<`));
		expect(underWay[i]).not.toContain('Mark done');
		expect(underWay[1]).toContain('Mark done');

		const done = rows(session, { sets: [squat(session)], session: saved(session) });
		expect(summary(done[i]!)).not.toMatch(/class="(minutes|partial)/);
		expect(done[i]).not.toContain('Mark done');
		expect(summary(done[1]!)).toMatch(/class="partial[^>]*>1\/3</);
	});
});
