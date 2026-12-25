import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// why: on 2026-12-25 the nightly coach threw away a good week because specs read the calendar it had just updated. Text is all this sees: a spec that reaches head-coach/ through code not named here passes it, and running the suite on a rewritten head-coach/ is the full proof
const directRead = /\b(?:readFileSync|readdirSync|globSync|cpSync|symlinkSync|jsonFiles|readJson|readWeek)\(\s*(?:path\.(?:join|resolve)\(\s*(?:repo|process\.cwd\(\))\s*,\s*)?['"`](?:\.\/)?head-coach(?:\/(?:weeks|changes|decisions\.jsonl|locations\.json)|['"`])/;
const defaultsToLive = /\b(?:loadPlan|loadCoachUpdates|planLastScores|scenarios|readCalendar|readLivePlan|readDecisions)\(\)/;
const copiesLive = /\[[^\]\n]*['"`]head-coach['"`][^\]\n]*\]\)\s*(?:cpSync|symlinkSync)\(/;

const inScratch = /process\.chdir\(/;
const planReplaced = /vi\.mock\(['"`][^'"`]*\/plan\.ts['"`]/;

const readsLive = (source: string) => copiesLive.test(source) || (!inScratch.test(source) && (directRead.test(source) || (defaultsToLive.test(source) && !planReplaced.test(source))));

describe('claim: what the athlete or the coach writes in head-coach/ cannot fail a unit spec that is not about it', () => {
	it('only the specs that prove the live data loads read it (rules out a new spec asserting on whatever the coach wrote last)', () => {
		const specs = globSync('{src,lint,scripts}/**/*.spec.ts').filter((file) => !file.endsWith('.local.spec.ts') && file !== 'scripts/live-head-coach.spec.ts');
		expect(specs.length).toBeGreaterThan(100);
		expect(specs.filter((file) => readsLive(readFileSync(file, 'utf8'))).toSorted(), 'use scripts/fixtures/frozen-repo.ts, or loadPlan(undefined, {})').toEqual([
			'scripts/head-coach-holds.spec.ts',
			'src/lib/domain/locations.spec.ts',
			'src/lib/server/plan-rest.spec.ts',
			'src/lib/server/plan-weeks-load.spec.ts',
			'src/lib/server/plan.spec.ts'
		]);
	});

	it.each([
		['the calendar, in locations-pull', "const committed = readFileSync('head-coach/locations.json', 'utf8');"],
		['a copy of the directory, in coach-tick-smoke', "for (const sub of ['head-coach', 'plan']) cpSync(path.join(repo, sub), path.join(dir, sub), { recursive: true });"],
		['the same copy before a chdir, in coach-tick-tier', "for (const sub of ['head-coach', 'plan']) cpSync(path.join(repo, sub), path.join(sandbox, sub));\nprocess.chdir(sandbox);"],
		['a link to it, in coach-leaderboard', "for (const name of ['scripts', 'plan', 'head-coach']) symlinkSync(path.resolve(name), path.join(dir, name));"],
		['the served plan, in logged-progress', 'const plan = loadPlan();'],
		['its tests, in last-score-links', 'const { history } = planLastScores();'],
		['the eval scenarios, in coach-checks', 'const all = scenarios();']
	])('%s is seen (rules out a check that misses the forms that depended on live data on 2026-12-25)', (_, source) => {
		expect(readsLive(source)).toBe(true);
	});
});
