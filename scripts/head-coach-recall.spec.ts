import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { coachNames } from './head-coach/context.ts';
import { RecallCase, missingTerms } from './head-coach-recall.ts';

const cases = z.array(RecallCase).parse(JSON.parse(readFileSync('scripts/head-coach/recall.json', 'utf8')));

describe('recall cases', () => {
	it('scripts/head-coach/recall.json parses and covers each of the six profiles (rules out a malformed case file that only fails when spending money)', () => {
		expect(cases.length).toBeGreaterThan(0);
		expect(new Set(cases.map((c) => c.coach))).toEqual(new Set(coachNames));
		for (const c of cases) expect(existsSync(`profiles/${c.coach}.md`), c.coach).toBe(true);
	});

	it.each(cases.map((c) => [c.coach, c.question, c.expect] as const))('%s: %s: every pattern compiles', (_coach, _q, patterns) => {
		for (const p of patterns) expect(() => new RegExp(p, 'i'), p).not.toThrow();
	});

	it('missingTerms matches case-insensitively as regular expressions and returns the misses (rules out substring or case-sensitive matching)', () => {
		expect(missingTerms('Week 1 ends with 85% for AMRAP', ['85', '(5\\+|as many|amrap)'])).toEqual([]);
		expect(missingTerms('Week 1 ends with 85%', ['85', 'amrap'])).toEqual(['amrap']);
	});
});
