const nbsp = ' ';

// why: a number never wraps away from its unit or its "x" ("5 x" and "800 m" each stay whole); a cell too narrow for "5 x 800 m" breaks between the two, never inside one
export const keepTogether = (text: string): string =>
	text.replaceAll(/(\d)\s+([x×])(?=\s+\d)/g, `$1${nbsp}$2`).replaceAll(/(\d)\s+(?=(?:m|mi|km|min|s|lb|cal|reps?)\b)/g, `$1${nbsp}`);

const shy = '\u00ad';

// why: the marks stay on the line with the label's first word, so a wrapped cell never strands its dot; a long first word ("Descending") may hyphenate after its sixth letter, which shows only when marks and the whole word cannot fit the cell
export function splitFirstWord(text: string): [first: string, rest: string] {
	const at = text.indexOf(' ');
	const [word, after] = at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at)];
	return /^\p{L}{9,}$/u.test(word) ? [word.slice(0, 6), `${shy}${word.slice(6)}${after}`] : [word, after];
}
