import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SessionRecord } from '#lib/domain/log.ts';
import { PlanSession } from '#lib/domain/plan.ts';
import { blockLines, loggedText } from '#lib/features/today/prescription-lines.ts';
import { athleteRecord } from './record.ts';

const plan = PlanSession.parse(JSON.parse(readFileSync('e2e/fixtures/interval-day/2026-12-30.json', 'utf8')));
const before = SessionRecord.parse({ kind: 'session', id: '019b7000-0000-7000-8000-000000000022', sessionId: plan.id, sessionDate: plan.date, rpe: 8, loggedAt: '2026-12-30T17:00:00.000Z', deviceId: 'fixture', revision: 1 });
const timed = SessionRecord.parse({ ...before, intervalTimes: [{ blockIndex: 1, prescriptionIndex: 0, seconds: [251, null, 255, 250] }] });

describe('claim 2: the interval times are shown where the day is read', () => {
	it("Today's 4 x 800 m line lists each round with a dash for the blank, and no other line of the day does (rules out dropping the blank, or times on the easy run)", () => {
		const shown = plan.blocks.flatMap((block, i) => blockLines(block).map((line) => loggedText(line, i, { sets: [], session: timed })));
		expect(shown.filter(Boolean)).toEqual(['✓ 4:11 · – · 4:15 · 4:10']);
	});

	it('the head coach reads them on the interval block, in order with the blank, and reads none on a day without them (rules out the coach seeing only the RPE, or a shifted round)', () => {
		const blocks = (record: SessionRecord) => athleteRecord({ plan: [plan], records: [record], today: '2026-12-31', from: '2026-12-28', to: '2027-01-03' }).find((d) => d.date === plan.date)?.blocks ?? [];
		expect(blocks(timed).filter((b) => b.intervalTimes)).toMatchObject([{ block: '4 x 800 m', intervalTimes: ['4:11', null, '4:15', '4:10'] }]);
		expect(blocks(before).filter((b) => 'intervalTimes' in b)).toEqual([]);
	});
});
