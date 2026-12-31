import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanSession, PlanWeek } from '#lib/domain/plan.ts';
import { logSteps } from './steps.ts';

const sessions = globSync('{plan,head-coach/weeks,e2e/fixtures/plan,e2e/fixtures/coach/weeks}/week-*.json').flatMap((file) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8'))));

// why: the pair the athlete met on 2026-12-31 (head-coach/weeks/week-05.json), kept here because the coach may rewrite that file
const met = PlanSession.parse({
	...sessions[0],
	blocks: [
		{
			name: 'Floor press and ring row',
			kind: 'strength',
			minutes: 15,
			hard: false,
			alternate: true,
			restSeconds: 75,
			prescriptions: [
				{ kind: 'fixedSets', movement: 'bench_press', name: 'DB floor press', sets: 4, reps: 8, load: 45 },
				{ kind: 'fixedSets', movement: 'ring_row', sets: 4, reps: 10, rateEffort: true }
			]
		}
	]
});

const asks = (session: PlanSession, blockIndex: number) =>
	logSteps(session)
		.filter((s) => s.blockIndex === blockIndex)
		.map((s) => ({ prescription: s.prescriptionIndex, asked: s.rateEffort === true }));
const rated = (block: PlanSession['blocks'][number]) => block.prescriptions.map((p) => 'rateEffort' in p && p.rateEffort === true);

describe('claim 5: an alternating pair asks for effort on both sets or on neither', () => {
	it('floor press and ring row, rated on the row alone, ask on all eight sets (rules out the row alone asking, or the question dropped)', () => {
		expect(asks(met, 0).map((s) => s.asked)).toEqual(Array(8).fill(true));
	});

	it('every alternating block of every served week asks on all its sets or none, and on none unless the coach rated one (rules out a pair split in a week the example does not cover, or every pair rated)', () => {
		const seen = { all: 0, none: 0 };
		for (const session of sessions)
			for (const [b, block] of session.blocks.entries()) {
				if (!block.alternate) continue;
				const expected = rated(block).includes(true);
				expect(new Set(asks(session, b).map((s) => s.asked)), `${session.date} ${block.name}`).toEqual(new Set([expected]));
				seen[expected ? 'all' : 'none']++;
			}
		expect(Math.min(seen.all, seen.none)).toBeGreaterThan(0);
	});

	it('every other block asks exactly where the coach rated the prescription (rules out main and back-off sets rated together)', () => {
		let mixed = 0;
		for (const session of sessions)
			for (const [b, block] of session.blocks.entries()) {
				if (block.alternate) continue;
				const own = rated(block);
				const steps = asks(session, b);
				for (const step of steps) expect(step.asked, `${session.date} ${block.name}`).toBe(own[step.prescription]);
				if (new Set(steps.map((s) => s.asked)).size === 2) mixed++;
			}
		expect(mixed).toBeGreaterThan(0);
	});
});
