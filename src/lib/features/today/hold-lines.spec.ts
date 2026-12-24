import { describe, expect, it } from 'vitest';
import { LogRecord, type DayLog } from '#lib/domain/log.ts';
import type { Block, Prescription } from '#lib/domain/plan.ts';
import { blockLines, loggedText } from './prescription-lines.ts';

const block = (...prescriptions: Prescription[]): Block => ({ name: 'L-sit', kind: 'skill', minutes: 6, hard: false, restSeconds: 60, prescriptions });
const lineOf = (p: Prescription) => blockLines(block(p))[0]!;
const lSit: Prescription = { kind: 'holdSets', movement: 'l_sit', sets: 4, seconds: 15 };

// why: undefined is a hold logged before the change, one rep and no seconds
const log = (...held: (number | undefined)[]): DayLog => ({
	session: undefined,
	sets: held.map((seconds, setIndex) =>
		LogRecord.parse({
			id: `01938a5e-0000-7000-8000-00000000080${setIndex}`,
			sessionDate: '2026-12-24',
			blockIndex: 4,
			prescriptionIndex: 0,
			setIndex,
			movement: 'l_sit',
			reps: 1,
			...(seconds === undefined ? {} : { seconds }),
			loggedAt: '2026-12-24T17:00:00.000Z',
			deviceId: 'device-1',
			revision: 1
		})
	)
});
const logged = (...held: (number | undefined)[]) => loggedText(lineOf(lSit), 4, log(...held));

describe('claim 3: Today reads a hold in seconds', () => {
	it.each<[string, Prescription]>([
		['L-sit 4 × 15 s', lSit],
		['L-sit 4 × 15-20 s · dip bars', { ...lSit, secondsTo: 20, caption: 'dip bars' }],
		['Plank 3 × 60 s', { kind: 'holdSets', movement: 'plank', sets: 3, seconds: 60 }],
		['Handstand hold 3 × 30 s', { kind: 'holdSets', movement: 'hspu', name: 'Handstand hold', sets: 3, seconds: 30 }],
		['Plank 3 × 60 s at 25 lb', { kind: 'holdSets', movement: 'plank', sets: 3, seconds: 60, load: 25 }]
	])('"%s" (rules out "4 × 1", a time with no unit, "15-undefined", or the letter x)', (text, prescription) => {
		expect(lineOf(prescription).text).toBe(text);
	});

	it('the block\'s rest still follows its holds (rules out a hold block read as having no sets)', () => {
		expect(blockLines(block(lSit)).map((l) => l.text)).toEqual(['L-sit 4 × 15 s', '1 min rest']);
	});
});

describe('claim 3: Today reads what was held', () => {
	it('15 then 12 seconds read "✓ 15/12 s" (rules out "✓ 1/1", the reps every hold carries)', () => {
		expect(logged(15, 12)).toBe('✓ 15/12 s');
	});

	it('nothing logged shows nothing, and a hold of 0 s shows its 0 (rules out a falsy check that hides a failed hold)', () => {
		expect(logged()).toBeUndefined();
		expect(logged(0)).toBe('✓ 0 s');
	});

	it('holds logged before the change read "✓" alone (rules out "✓ 1/1", "✓ 1/1 s" or "✓ undefined s")', () => {
		expect(logged(undefined)).toBe('✓');
		expect(logged(undefined, undefined, undefined)).toBe('✓');
	});

	it('an old hold beside a timed one keeps the timed one\'s seconds and claims none of its own (rules out the old one read as 1 s, or dropped so the times shift)', () => {
		const text = logged(undefined, 15)!;
		expect(text).toMatch(/^✓ \D+15 s$/);
	});
});
