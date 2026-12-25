import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const rule = '.claude/rules/design-system.md';
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(rule, 'utf8'))?.[1] ?? '';
const { paths = [] } = (parse(frontmatter) ?? {}) as { paths?: string[] };
const loadsFor = (file: string) => paths.some((glob) => path.matchesGlob(file, glob));

describe('DESIGN-SYSTEM.md reaches agents only when they open UI files', () => {
	// why: tried in real sessions, a rule file that @-imports the document loads it in every session, whatever its paths say
	it('the rule is a symlink to DESIGN-SYSTEM.md; rules out a copy that drifts, or a rule that @-imports it', () => {
		expect(lstatSync(rule).isSymbolicLink()).toBe(true);
		expect(realpathSync(rule)).toBe(realpathSync('DESIGN-SYSTEM.md'));
	});

	it.each(['CLAUDE.md', 'AGENTS.md', 'DESIGN.md'])('%s, loaded in every session, does not import it; rules out moving the import instead of removing it', (file) => {
		expect(readFileSync(file, 'utf8')).not.toMatch(/@\S*design-system\.md/i);
	});

	it('its paths cover every component, src/lib/ui file and e2e file in the repo; rules out missing frontmatter, or a glob that skips nested or [param] routes', () => {
		const ui = tracked.filter((file) => file.endsWith('.svelte') || file.startsWith('src/lib/ui/') || file.startsWith('e2e/'));
		expect(ui.length).toBeGreaterThan(0);
		expect(ui.filter((file) => !loadsFor(file))).toEqual([]);
	});

	it('its paths leave out scripts, lint, server and domain code; rules out a catch-all glob that loads it everywhere', () => {
		const other = tracked.filter((file) => /^(scripts|lint|src\/lib\/(server|domain))\/.*\.ts$/.test(file));
		expect(other.length).toBeGreaterThan(0);
		expect(other.filter(loadsFor)).toEqual([]);
	});
});
