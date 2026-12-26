import { readFileSync } from 'node:fs';
import path from 'node:path';
import { changesRendering } from './e2e-scope.ts';

// why: the app is built from none of these, so main and Vercel skip them too (ci.yml, vercel.json)
export const docs = ['.sprint/**', 'team/**', 'profiles/**', '*.md', 'data/README.md'];
// why: many unit tests read team/ and profiles/; the few that read these are named in ci.yml's docs-only step, and ci-scope.spec.ts finds any that is missing
export const prose = ['.sprint/**', '*.md', 'data/README.md'];

const outside = (changed: string[], globs: string[]) => changed.some((file) => !globs.some((glob) => path.posix.matchesGlob(file, glob)));

export interface Scope {
	app: boolean;
	tests: boolean;
	e2e: boolean;
}

// why: what may be skipped is listed, so a new folder is checked until someone says otherwise; an empty list is no proof that nothing changed
export const scopeOf = (changed: string[], allPages = false): Scope => ({
	app: changed.length === 0 || outside(changed, docs),
	tests: changed.length === 0 || outside(changed, prose),
	e2e: changed.length === 0 || allPages || changesRendering(changed)
});

if (import.meta.main) {
	const changed = readFileSync(0, 'utf8').split('\n').filter(Boolean);
	for (const [name, run] of Object.entries(scopeOf(changed, process.argv.includes('--all')))) console.log(`${name}=${run ? 'run' : ''}`);
}
