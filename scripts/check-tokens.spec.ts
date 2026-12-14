import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { listRepoFiles } from './repo-files.ts';
import { scanned, styleRegions, tokenProblems, tokensFile } from './check-tokens.ts';

const svelte = (css: string) => `<script lang="ts">\n\tconst a = '#fff';\n</script>\n\n<p>#fff</p>\n\n<style>\n${css}\n</style>\n`;

describe('check-tokens', () => {
	it('passes declarations that use tokens, 0, 50% and inherit', () => {
		const css = [
			'\t.a {',
			'\t\tcolor: var(--text-primary);',
			'\t\tbackground: color-mix(in srgb, var(--bg-base) 72%, transparent);',
			'\t\tfont-size: var(--type-body);',
			'\t\tborder-radius: var(--radius-lg) var(--radius-lg) 0 0;',
			'\t\tpadding: 0 6px;',
			'\t}',
			'\t.b { border-radius: 50%; }',
			'\t.c { border-radius: 0px; font: inherit; }'
		].join('\n');
		expect(tokenProblems('src/a.svelte', svelte(css))).toEqual([]);
	});

	it('fails a hex colour with the file and line, and ignores markup and script', () => {
		expect(tokenProblems('src/lib/ui/X.svelte', svelte('\t.a {\n\t\tcolor: #fff;\n\t}'))).toEqual([
			"src/lib/ui/X.svelte:9: color: '#fff' is a colour literal; use a colour role from tokens.css (DESIGN-SYSTEM.md §3), or add /* token-exempt: <why> */ on the line."
		]);
	});

	it.each([
		['background: #000a;', '#000a'],
		['box-shadow: 0 0 0 1px #2fd8c6;', '#2fd8c6'],
		['color: rgb(255 0 0);', 'rgb('],
		['color: rgba(0, 0, 0, 0.5);', 'rgba('],
		['background: hsl(10 50% 50%);', 'hsl('],
		['--local: #abcdef;', '#abcdef']
	])('fails the colour literal in %s', (declaration, literal) => {
		const [problem] = tokenProblems('a.svelte', svelte(`\t.a { ${declaration} }`));
		expect(problem).toContain(`'${literal}' is a colour literal`);
	});

	it.each([
		['font-size: 13px;', '13px'],
		['font-size: 1.2rem;', '1.2rem'],
		['font: 600 17px/1.2 var(--font-sans);', '17px']
	])('fails the font size literal in %s', (declaration, literal) => {
		expect(tokenProblems('a.svelte', svelte(`\t.a { ${declaration} }`))).toEqual([
			expect.stringContaining(`'${literal}' is a font size literal`)
		]);
	});

	it.each([
		['border-radius: 16px;', '16px'],
		['border-radius: var(--radius-md) 4px;', '4px'],
		['border-top-left-radius: 0.5px;', '0.5px']
	])('fails the radius literal in %s', (declaration, literal) => {
		expect(tokenProblems('a.svelte', svelte(`\t.a { ${declaration} }`))).toEqual([
			expect.stringContaining(`'${literal}' is a radius literal`)
		]);
	});

	it.each([
		['color: #fff;', 'DESIGN-SYSTEM.md §3'],
		['font-size: 13px;', 'DESIGN-SYSTEM.md §4'],
		['border-radius: 16px;', 'DESIGN-SYSTEM.md §4']
	])('cites %s against %s, not DESIGN.md; rules out a message still pointing at the principles file or the wrong section', (declaration, citation) => {
		const [problem] = tokenProblems('a.svelte', svelte(`\t.a { ${declaration} }`));
		expect(problem).toContain(`(${citation})`);
		expect(problem).not.toMatch(/(^|[^-\w])DESIGN\.md/);
	});

	it('does not read selectors, at-rules or comments as declarations', () => {
		const css = [
			'\t/* color: #fff; font-size: 12px */',
			'\t#abc:hover,',
			'\t.b:has(> .c) {',
			'\t\tcolor: var(--accent);',
			'\t}',
			'\t@media (max-width: 1023px) {',
			'\t\t.d { color: var(--accent); }',
			'\t}'
		].join('\n');
		expect(tokenProblems('a.svelte', svelte(css))).toEqual([]);
	});

	it('reports a multi-line value at the line holding the literal', () => {
		const css = '\t.a {\n\t\tbox-shadow:\n\t\t\t0 0 0 1px var(--accent),\n\t\t\t0 1px 2px #0008;\n\t}';
		expect(tokenProblems('a.svelte', svelte(css))).toEqual([expect.stringMatching(/^a\.svelte:11: box-shadow: '#0008'/)]);
	});

	it('accepts a literal only with a token-exempt reason on the same line', () => {
		expect(tokenProblems('a.svelte', svelte('\t.a { color: #fff; /* token-exempt: third-party embed */ }'))).toEqual([]);
		expect(tokenProblems('a.svelte', svelte('\t.a { color: #fff; /* token-exempt: */ }'))).toHaveLength(1);
		expect(tokenProblems('a.svelte', svelte('\t/* token-exempt: wrong line */\n\t.a { color: #fff; }'))).toHaveLength(1);
	});

	it('scans every style block in a component, and plain css files from line 1', () => {
		const two = '<style>\n.a { color: #111; }\n</style>\n<svelte:head>\n<style>\n.b { color: #222; }\n</style>\n</svelte:head>\n';
		expect(styleRegions('a.svelte', two)).toHaveLength(2);
		expect(tokenProblems('a.svelte', two).map((p) => p.split(': ')[0])).toEqual(['a.svelte:2', 'a.svelte:6']);
		expect(tokenProblems('src/app.css', '.a {\n\tfont-size: 14px;\n}\n')).toEqual([expect.stringMatching(/^src\/app\.css:2: /)]);
	});

	it('scans components and css, but not tokens.css', () => {
		expect(scanned('src/lib/ui/Mark.svelte')).toBe(true);
		expect(scanned('src/lib/ui/other.css')).toBe(true);
		expect(scanned(tokensFile)).toBe(false);
		expect(scanned('src/lib/domain/plan.ts')).toBe(false);
	});

	it('passes on every component and stylesheet in the repo', () => {
		const files = listRepoFiles().filter(scanned);
		expect(files.length).toBeGreaterThan(30);
		expect(files.flatMap((file) => tokenProblems(file, readFileSync(file, 'utf8')))).toEqual([]);
	});
});
