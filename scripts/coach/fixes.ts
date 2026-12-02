import { z } from 'zod';

export const Fix = z.strictObject({
	grade: z.enum(['MEANING', 'WORDING']),
	wrong: z.string().min(1),
	right: z.string(),
	reason: z.string().min(1).optional()
});
export type Fix = z.infer<typeof Fix>;

export const countOf = (text: string, part: string) => text.split(part).length - 1;

export function fixProblem(text: string, fix: Fix): string | undefined {
	if (fix.wrong === fix.right) return `"${fix.wrong}" is replaced by itself`;
	const found = countOf(text, fix.wrong);
	if (found === 1) return undefined;
	return `"${fix.wrong}" appears ${found} times in the text shown; it must appear exactly once`;
}

const spanOf = (text: string, fix: Fix) => ({ start: text.indexOf(fix.wrong), end: text.indexOf(fix.wrong) + fix.wrong.length });

export function clash(text: string, a: Fix, b: Fix): boolean {
	if (a.wrong === b.wrong) return a.right !== b.right;
	const [one, two] = [spanOf(text, a), spanOf(text, b)];
	return one.start < two.end && two.start < one.end;
}

export function applyFixes(text: string, fixes: readonly Fix[]): string {
	const unique = [...new Map(fixes.map((f) => [f.wrong, f])).values()];
	return unique
		.map((fix) => ({ fix, ...spanOf(text, fix) }))
		.toSorted((a, b) => b.start - a.start)
		.reduce((out, { fix, start, end }) => out.slice(0, start) + fix.right + out.slice(end), text);
}

const mostWordingChoices = 8;

const subsets = <T>(items: readonly T[]): T[][] => items.reduce<T[][]>((sets, item) => [...sets, ...sets.map((s) => [...s, item])], [[]]);

export function appliedFixes(shown: string, current: string, fixes: readonly Fix[]): Fix[] | undefined {
	const meaning = fixes.filter((f) => f.grade === 'MEANING');
	const wording = fixes.filter((f) => f.grade === 'WORDING');
	const choices = wording.length > mostWordingChoices ? [[], wording] : subsets(wording);
	return choices.map((chosen) => [...meaning, ...chosen]).find((chosen) => applyFixes(shown, chosen) === current);
}

export function changedLines(before: string, after: string): string[] {
	const [old, now] = [before.split('\n'), after.split('\n')];
	return [...old.filter((l) => !now.includes(l)).map((l) => `WAS ${l}`), ...now.filter((l) => !old.includes(l)).map((l) => `NOW ${l}`)];
}
