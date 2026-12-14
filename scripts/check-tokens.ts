import { readFileSync } from 'node:fs';
import { listRepoFiles, report } from './repo-files.ts';

export const tokensFile = 'src/lib/ui/tokens.css';

const colourLiteral = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/gi;
const lengthLiteral = /(?<![\w-])\d*\.?\d+(?:px|rem)\b/gi;
const exempt = /\/\*\s*token-exempt:\s*\S[^*]*\*\//;

interface Hit {
	text: string;
	index: number;
}

interface Rule {
	applies: (property: string) => boolean;
	find: (value: string) => Hit | undefined;
	message: string;
}

const first = (pattern: RegExp, value: string, keep: (text: string) => boolean = () => true): Hit | undefined => {
	for (const match of value.matchAll(pattern)) {
		if (keep(match[0])) return { text: match[0], index: match.index };
	}
	return undefined;
};

const rules: Rule[] = [
	{
		applies: () => true,
		find: (value) => first(colourLiteral, value),
		message: 'colour literal; use a colour role from tokens.css (DESIGN-SYSTEM.md §3)'
	},
	{
		applies: (property) => property === 'font-size' || property === 'font',
		find: (value) => first(lengthLiteral, value),
		message: 'font size literal; use a --type-* token (DESIGN-SYSTEM.md §4)'
	},
	{
		applies: (property) => /^border(?:-[a-z]+)*-radius$/.test(property),
		find: (value) => first(lengthLiteral, value, (text) => parseFloat(text) !== 0),
		message: 'radius literal; use a --radius-* token, 0 or 50% (DESIGN-SYSTEM.md §4)'
	}
];

export interface Region {
	text: string;
	line: number;
}

export function styleRegions(file: string, source: string): Region[] {
	if (file.endsWith('.css')) return [{ text: source, line: 1 }];
	const regions: Region[] = [];
	for (const match of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) {
		const start = match.index + match[0].indexOf('>') + 1;
		regions.push({ text: match[1] ?? '', line: source.slice(0, start).split('\n').length });
	}
	return regions;
}

const blankComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));

export function tokenProblems(file: string, source: string): string[] {
	const problems: string[] = [];
	for (const region of styleRegions(file, source)) {
		const raw = region.text.split('\n');
		const css = blankComments(region.text);
		for (const segment of css.matchAll(/[^{};]+(?=[{};]|$)/g)) {
			const end = segment.index + segment[0].length;
			if (css[end] === '{') continue;
			const declaration = /^(\s*)(-{0,2}[a-z][\w-]*)\s*:([\s\S]*)$/i.exec(segment[0]);
			if (!declaration) continue;
			const property = (declaration[2] ?? '').toLowerCase();
			const value = declaration[3] ?? '';
			const valueStart = end - value.length;
			for (const rule of rules) {
				if (!rule.applies(property)) continue;
				const hit = rule.find(value);
				if (!hit) continue;
				const lineInRegion = css.slice(0, valueStart + hit.index).split('\n').length - 1;
				if (exempt.test(raw[lineInRegion] ?? '')) continue;
				problems.push(`${file}:${region.line + lineInRegion}: ${property}: '${hit.text}' is a ${rule.message}, or add /* token-exempt: <why> */ on the line.`);
			}
		}
	}
	return problems;
}

export const scanned = (file: string) => (file.endsWith('.svelte') || file.endsWith('.css')) && file !== tokensFile;

if (import.meta.main) {
	const problems = listRepoFiles()
		.filter(scanned)
		.flatMap((file) => tokenProblems(file, readFileSync(file, 'utf8')));
	report(problems, 'check-tokens: ok');
}
