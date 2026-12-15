import { describe, expect, it } from 'vitest';
import { changeOf } from './route.ts';
import { readSettings } from './settings.ts';
import { readSignatures } from './signatures.ts';
import { planUnits } from './units.ts';

const units = planUnits(readSignatures()!.inputs, readSettings());
const textOf = (id: string) => units.find((u) => u.id === id)?.text ?? expect.fail(`no unit ${id}`);
const tempo = textOf('block:evo5-w03-wed:2 mi tempo');
const metcon = textOf('block:evo5-w03-mon:Long metcon');
const swap = (text: string, from: string, to: string) => {
	expect(text.split(from)).toHaveLength(2);
	return text.replace(from, to);
};

describe('claim 2: work or wording', () => {
	it.each([
		['a number', tempo, 'Cooldown: 0.5 mi easy.', 'Cooldown: 0.75 mi easy.'],
		['a pace', tempo, 'continuous at 8:32/mi to 8:53/mi', 'continuous at 8:32/mi to 8:59/mi'],
		['"stop" removed', tempo, 'Pain: stop.', 'Pain: walk.'],
		['"skip" added', tempo, '3 x 20 s relaxed pick-ups.', '3 x 20 s relaxed pick-ups; skip them if tight.'],
		['"only" added', tempo, 'Do not race it.', 'Race it only in your head.'],
		['"pain" removed', tempo, 'Pain or calf tightness: stop, walk home, log it.', 'Soreness or calf tightness: stop, walk home, log it.'],
		// why: re-prescribed for movement variants: the signed line now names the hang, so the swap starts from "6 hang power cleans"; still one movement word changed, numbers unchanged
		['a logged WORK line, numbers unchanged (structure)', metcon, 'WORK 6 hang power cleans', 'WORK 6 hang squat cleans'],
		['the block header', tempo, '## 2 mi tempo | 36 min | hard', '## 2 mi tempo | 36 min']
	])('%s is a work change (rules out a classifier blind to it)', (_, text, from, to) => {
		expect(changeOf(text, swap(text, from, to))).toBe('work');
	});

	it.each([
		['a synonym', tempo, 'relaxed pick-ups', 'loose pick-ups'],
		['reworded advice, same guarded words', metcon, 'Cleans unbroken; even rounds.', 'Keep cleans unbroken and rounds even.']
	])('%s is wording only (rules out treating every edit as work)', (_, text, from, to) => {
		expect(changeOf(text, swap(text, from, to))).toBe('words');
	});

	it('text never signed before is new, not wording', () => {
		expect(changeOf(undefined, tempo)).not.toBe('words');
	});
});
