import { describe, expect, it } from 'vitest';
import weekSeven from '../../../../plan/week-07.json' with { type: 'json' };
import weekThirteen from '../../../../plan/week-13.json' with { type: 'json' };
import { PlanWeek } from '#lib/domain/plan.ts';
import { clockDigits, readScore, runLines, scoreText } from './session-step.ts';

const planned = [weekSeven, weekThirteen].flatMap((week) => PlanWeek.parse(week));
const session = (id: string) => planned.find((s) => s.id === id)!;

// why: re-prescribed for session phases: runLines drops contingencies like Today's face does; in these runs that is exactly the pain line, named here rather than derived with isContingency
const painLine = 'Pain or calf tightness: stop, walk home, log it.';

describe('runLines, the face text of the run after Start', () => {
	it.each([
		['evo5-w07-sat', 'Long run'],
		['evo5-w07-tue', 'Easy run'],
		['evo5-w13-sat', '400 test']
	])('%s is every line of %s but its pain contingency, in order, and nothing else (rules out one line, the lines behind More, the contingency kept, or the lifts and Grace beside it)', (id, name) => {
		const run = session(id).blocks.find((b) => b.name === name)!;
		const free = run.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : []));
		expect(free).toContain(painLine);
		const face = free.filter((text) => text !== painLine);
		expect(face.length).toBeGreaterThan(1);
		expect(runLines(session(id))).toEqual(face);
	});

	it.each(['evo5-w07-mon', 'evo5-w07-fri', 'evo5-w13-mon'])('%s, a day without a run, has none (rules out lifting or metcon lines)', (id) => {
		expect(runLines(session(id))).toEqual([]);
	});
});

const fran = { blockIndex: 1, prescriptionIndex: 0, type: 'time' as const };
const cindy = { blockIndex: 2, prescriptionIndex: 0, type: 'rounds_reps' as const };

describe('readScore', () => {
	it('reads a time or rounds+reps with parseScore, and leaves an empty field unscored', () => {
		expect(readScore('4:05', fran)).toEqual({ ...fran, value: 245 });
		expect(readScore('12+7', cindy)).toEqual({ ...cindy, value: 12.007 });
		expect(readScore('19', cindy)).toEqual({ ...cindy, value: 19 });
		expect(readScore('  ', fran)).toBeUndefined();
	});

	it('flags what does not parse, or parses into nonsense', () => {
		for (const text of ['4', '4:5', 'fast', '4:65']) expect(readScore(text, fran), text).toBe('invalid');
		for (const text of ['12+', '12+1000', '5:00', 'x']) expect(readScore(text, cindy), text).toBe('invalid');
	});

	it('shows a saved score the way it was typed', () => {
		expect(scoreText({ ...fran, value: 245 })).toBe('4:05');
		expect(scoreText({ ...cindy, value: 12.007 })).toBe('12+7');
	});
});

describe('clockDigits', () => {
	it('fills a clock from the right as digits are typed, and backs out the same way', () => {
		const typed = ['', '1', '12', '123', '1234'].map((digits) => clockDigits(digits));
		expect(typed).toEqual(['', '0:01', '0:12', '1:23', '12:34']);
		expect(clockDigits('0:012')).toBe('0:12');
		expect(clockDigits('12:3')).toBe('1:23');
		expect(clockDigits('12:345')).toBe('12:34');
	});
});
