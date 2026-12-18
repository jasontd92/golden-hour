import type { Plugin } from 'vite';

// why: the coach feed is built from head-coach/decisions.jsonl, head-coach/changes and head-coach/weeks, which the daily tick commits to main; e2e must prove the screens on a frozen history (the real 2026-12-08 rewrite of week 2 and a few failures around it), never fake history committed to head-coach/, and never on what the coach writes tomorrow
export const coachSource = 'src/lib/server/coach.ts';
export const coachFixture = '/e2e/fixtures/coach/';
export const coachGlobs = ['/head-coach/decisions.jsonl', '/head-coach/changes/*.json', '/head-coach/weeks/week-*.json'];

export function redirectCoachGlobs(code: string): string {
	let out = code;
	for (const glob of coachGlobs) {
		const literal = `'${glob}'`;
		// why: a loader that moved or renamed a glob would otherwise build silently against the live history and the specs would test the wrong data
		if (!out.includes(literal)) throw new Error(`${coachSource} no longer globs ${literal}; point e2e/coach-history.ts at its new source`);
		out = out.replaceAll(literal, `'${glob.replace('/head-coach/', coachFixture)}'`);
	}
	return out;
}

export function frozenCoachHistory(): Plugin {
	return {
		name: 'e2e-frozen-coach-history',
		enforce: 'pre',
		transform(code, id) {
			return id.split('?')[0]!.endsWith(coachSource) ? { code: redirectCoachGlobs(code), map: null } : undefined;
		}
	};
}
