import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dayLog, SessionRecord } from '#lib/domain/log.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import { blockLines, loggedText } from './prescription-lines.ts';

// why: real data, week 13 Saturday: the 400 test block, then Grace, each with one for-time prescription
const graceDay = PlanWeek.parse(JSON.parse(readFileSync('plan/week-13.json', 'utf8'))).find((s) => s.date === '2027-02-27')!;
const at = (name: string) => {
	const blockIndex = graceDay.blocks.findIndex((b) => b.name === name);
	return { blockIndex, prescriptionIndex: graceDay.blocks[blockIndex]!.prescriptions.findIndex((p) => p.kind === 'forTime') };
};
const fourHundred = at('400 test');
const grace = at('Grace');

const shown = (record: SessionRecord, blockIndex: number) =>
	blockLines(graceDay.blocks[blockIndex]!)
		.map((line) => loggedText(line, blockIndex, dayLog([record], '2027-02-27')))
		.filter((text) => text !== undefined);

const record = (fields: Partial<SessionRecord>): SessionRecord =>
	SessionRecord.parse({ kind: 'session', id: '01938a5e-0000-7000-8000-000000002728', sessionDate: '2027-02-27', rpe: 9, loggedAt: '2027-02-27T11:00:00Z', deviceId: 'd', revision: 1, ...fields });

describe('claim: each block line on Today and Day shows its own score', () => {
	it("the 400 test block reads ✓ 1:12 and Grace's reads ✓ 5:12, neither showing the other's (rules out both blocks showing the 400, or Grace showing nothing)", () => {
		const both = record({ score: { ...fourHundred, type: 'time', value: 72 }, otherScores: [{ ...grace, type: 'time', value: 312 }] });
		expect(shown(both, fourHundred.blockIndex)).toEqual(['✓ 1:12']);
		expect(shown(both, grace.blockIndex)).toEqual(['✓ 5:12']);
	});

	it('Grace capped at 87 reps reads ✓ 87 on its own line (rules out a capped second score drawn as a time)', () => {
		const capped = record({ score: { ...fourHundred, type: 'time', value: 72 }, otherScores: [{ ...grace, type: 'reps', value: 87 }] });
		expect(shown(capped, grace.blockIndex)).toEqual(['✓ 87']);
	});

	it('with only the 400 logged, Grace shows nothing (rules out the first score repeated on every scored block)', () => {
		const first = record({ score: { ...fourHundred, type: 'time', value: 72 } });
		expect(shown(first, fourHundred.blockIndex)).toEqual(['✓ 1:12']);
		expect(shown(first, grace.blockIndex)).toEqual([]);
	});
});
