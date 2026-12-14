import { describe, expect, it } from 'vitest';
import { splitFirstWord } from './cell-text.ts';

const shy = '­';
const joined = (text: string) => splitFirstWord(text).join('').replaceAll(shy, '');

describe('claim: a first word of nine or more letters may hyphenate after its sixth letter, and nothing else changes', () => {
	it('"Descending ladder" keeps "Descen" with the marks and puts a soft hyphen before "ding ladder" (rules out a long word left unbreakable beside two marks)', () => {
		expect(splitFirstWord('Descending ladder')).toEqual(['Descen', `${shy}ding ladder`]);
	});

	it('a nine-letter first word alone ("Intervals") gets the same soft hyphen (rules out a hyphen only for words followed by more text)', () => {
		expect(splitFirstWord('Intervals')).toEqual(['Interv', `${shy}als`]);
	});

	it('first words of eight letters or fewer ("Deadlift", "Fran"), and first words with digits ("5 x 800 m", "10k"), are not touched (rules out a hyphen in every word, or inside a number)', () => {
		expect(splitFirstWord('Deadlift day')).toEqual(['Deadlift', ' day']);
		expect(splitFirstWord('Squat + Fran')).toEqual(['Squat', ' + Fran']);
		expect(splitFirstWord('5 x 800 m')).toEqual(['5', ' x 800 m']);
		expect(splitFirstWord('10k')).toEqual(['10k', '']);
		expect(splitFirstWord('Long run')).toEqual(['Long', ' run']);
	});

	it('the text reads the same with the soft hyphen removed (rules out dropped or doubled letters)', () => {
		for (const text of ['Descending ladder', 'Intervals', 'Conditioning', 'Back squat', '']) expect(joined(text), text).toBe(text);
	});
});
