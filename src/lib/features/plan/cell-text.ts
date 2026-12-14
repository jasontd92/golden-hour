const nbsp = ' ';

// why: a number never wraps away from its unit or its "x" ("5 x" and "800 m" each stay whole); a cell too narrow for "5 x 800 m" breaks between the two, never inside one
export const keepTogether = (text: string): string =>
	text.replaceAll(/(\d)\s+([x×])(?=\s+\d)/g, `$1${nbsp}$2`).replaceAll(/(\d)\s+(?=(?:m|mi|km|min|s|lb|cal|reps?)\b)/g, `$1${nbsp}`);

// why: the marks stay on the line with the label's first word, so a wrapped cell never strands its dot alone
export function splitFirstWord(text: string): [first: string, rest: string] {
	const at = text.indexOf(' ');
	return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at)];
}
