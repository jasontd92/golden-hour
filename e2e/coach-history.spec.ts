import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coachGlobs, coachSource, redirectCoachGlobs } from './coach-history.ts';

// why: e2e/coach.e2e.ts asserts the frozen history in e2e/fixtures/coach; if the redirect silently stopped matching, the e2e build would serve the live head-coach/ history and those specs would test whatever the coach wrote last
describe('the e2e build serves the frozen coach history', () => {
	const source = readFileSync(coachSource, 'utf8');

	it('every coach glob in the loader is redirected to e2e/fixtures/coach, and none still reads head-coach/', () => {
		const out = redirectCoachGlobs(source);
		for (const glob of coachGlobs) expect(out).toContain(`'${glob.replace('/head-coach/', '/e2e/fixtures/coach/')}'`);
		expect(out).not.toMatch(/import\.meta\.glob[^(]*\(\s*'\/head-coach\//);
	});

	it('a loader that no longer globs one of the paths fails the build instead of serving live history', () => {
		expect(() => redirectCoachGlobs(source.replace("'/head-coach/changes/*.json'", "'/head-coach/diffs/*.json'"))).toThrow(/no longer globs/);
	});
});
