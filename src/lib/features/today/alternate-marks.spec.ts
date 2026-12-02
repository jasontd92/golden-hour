import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import weekSeven from '../../../../scripts/fixtures/pr54-app-text/plan/week-07.json' with { type: 'json' };
import type { DayLog, LogRecord } from '#lib/domain/log.ts';
import { PlanSession, PlanWeek } from '#lib/domain/plan.ts';
import SessionView from './SessionView.svelte';

// why: PR #54's plan predates the field; scripts/plan-alternate.spec.ts proves the generator marks this block
const week7 = (() => {
	const session = PlanWeek.parse(weekSeven).find((s) => s.id === 'evo5-w07-tue')!;
	return PlanSession.parse({ ...session, blocks: session.blocks.map((b) => (b.name === 'Accessory' ? { ...b, alternate: true } : b)) });
})();
const acc7 = week7.blocks.findIndex((b) => b.name === 'Accessory');

let n = 0;
const record = (prescriptionIndex: number, setIndex: number): LogRecord => ({
	id: `01938a5e-0000-7000-9000-${String(++n).padStart(12, '0')}`,
	sessionId: week7.id,
	sessionDate: week7.date,
	blockIndex: acc7,
	prescriptionIndex,
	setIndex,
	movement: prescriptionIndex === 0 ? 'bench_press' : 'weighted_row',
	reps: 8,
	loggedAt: '2026-12-01T17:00:00.000Z',
	deviceId: 'device-1',
	revision: 1
});
const html = (sets: [number, number][]) => {
	const log: DayLog = { sets: sets.map(([p, s]) => record(p, s)), session: undefined };
	return render(SessionView, { props: { session: week7, dayLabel: 'Today', log } }).body;
};

describe("claim 4: Today's done mark on an optional alternating block (real PR #54 week 7 Tuesday Accessory)", () => {
	it('press 1 skipped, row 1 logged: the mark reads "2 of 4 done", not 3 (rules out Today counting in the old press-then-row order)', () => {
		expect(html([[1, 0]])).toContain('aria-label="2 of 4 done"');
		expect(html([[1, 0]])).not.toContain('aria-label="3 of 4 done"');
	});

	it('press 2 logged alone: "3 of 4 done", press 1 and row 1 passed (rules out the old order, which reads 2 of 4)', () => {
		expect(html([[0, 1]])).toContain('aria-label="3 of 4 done"');
	});

	it('all four logged in the new order: the block is done, with no partial count (rules out a set counted twice or missed)', () => {
		expect(html([[0, 0], [1, 0], [0, 1], [1, 1]])).not.toMatch(/aria-label="\d of 4 done"/);
	});
});
