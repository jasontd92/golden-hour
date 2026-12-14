const nbsp = ' ';

// why: a number never wraps away from its unit or its "x" ("5 x 800 m" stays whole), so a two-line cell at 1024 breaks only between words
export const keepTogether = (text: string): string =>
	text.replaceAll(/(\d)\s+([x×])\s+(?=\d)/g, `$1${nbsp}$2${nbsp}`).replaceAll(/(\d)\s+(?=(?:m|mi|km|min|s|lb|cal|reps?)\b)/g, `$1${nbsp}`);

// why: the marks stay on the line with the label's first word, so a wrapped cell never strands its dot alone
export function splitFirstWord(text: string): [first: string, rest: string] {
	const at = text.indexOf(' ');
	return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at)];
}
