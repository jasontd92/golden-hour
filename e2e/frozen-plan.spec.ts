import { execFileSync } from 'node:child_process';
import { cpSync, globSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PlanWeek, type PlanSession } from '../src/lib/domain/plan.ts';
import { frozenDirs, frozenLoaders, outlineDirs, redirectLoader, refuseLive } from './frozen-plan.ts';
import { servedPlan } from './served-plan.ts';

// why: the specs assert and pick from e2e/fixtures; if a redirect silently stopped matching, their build would serve live data and they would test whatever the coach wrote last
describe('claim: the frozen e2e build reads nothing live', () => {
	it.each(Object.entries(frozenLoaders))('%s: every plan/ and head-coach/ source it reads is redirected to a file that exists (rules out a source left live, or pointed at nothing)', (loader, sources) => {
		const code = readFileSync(loader, 'utf8');
		for (const dirs of [frozenDirs, outlineDirs]) {
			const out = redirectLoader(loader, code, dirs);
			expect(out).not.toMatch(/(?:import\.meta\.glob[^(]*\(\s*|from )'[./]*\/(?:plan|head-coach)\//);
			const redirected = [...out.matchAll(/'\/(e2e\/fixtures\/[^']+)'/g)].map((m) => m[1]!);
			expect(redirected).toHaveLength(sources.length);
			for (const source of redirected) expect(globSync(source), source).not.toEqual([]);
		}
	});

	it.each(Object.entries(frozenLoaders).flatMap(([loader, sources]) => sources.map((source) => [loader, source] as const)))('%s no longer reading %s fails the build (rules out silently serving live data after a rename)', (loader, source) => {
		const code = readFileSync(loader, 'utf8').replaceAll(`'${source}'`, `'${source.replace(/(plan|head-coach)\//, '$1-v2/')}'`);
		expect(() => redirectLoader(loader, code)).toThrow(/no longer reads/);
	});

	it('any other module that reaches a live file fails the build, and the frozen copies do not (rules out a new loader the list does not know)', () => {
		for (const file of ['plan/week-01.json', 'plan/rules.json', 'head-coach/weeks/week-02.json', 'head-coach/decisions.jsonl', 'head-coach/locations.json']) expect(() => refuseLive(file), file).toThrow(/live/);
		for (const file of ['e2e/fixtures/plan/week-01.json', 'e2e/fixtures/coach/weeks/week-02.json', 'src/lib/domain/plan.ts', 'src/lib/features/plan/Plan.svelte']) expect(() => refuseLive(file), file).not.toThrow();
	});

	it('only live.e2e.ts names a live plan/ or head-coach/ path (rules out a spec body that reads live data while it runs, which no listing shows)', () => {
		const reads = globSync('e2e/*.ts', { exclude: ['**/*.local.*'] }).filter((file) => /['"`](?:\.{0,2}\/)*(?:plan|head-coach)\//.test(readFileSync(file, 'utf8')));
		expect(reads.sort()).toEqual(['e2e/frozen-plan.spec.ts', 'e2e/frozen-plan.ts', 'e2e/live.e2e.ts', 'e2e/served-plan.ts']);
	});
});

const addDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

function rewritten(week: PlanSession[]): PlanSession[] {
	const contents = week.map(({ date: _, id: __, tests: ___, ...rest }) => rest).reverse();
	return PlanWeek.parse(
		week.map(({ id, date }, i) => {
			const blocks = contents[i]!.blocks.toReversed().map((block, b) => ({ ...block, name: `Part ${b + 1}` }));
			const kept = blocks.filter((block) => block.kind !== 'metcon' && !block.prescriptions.some((p) => p.kind === 'forTime' || p.kind === 'amrap'));
			return { ...contents[i]!, id, date: addDay(date), title: `Day ${i + 1}`, blocks: kept.length > 0 ? kept : [{ ...blocks[0]!, prescriptions: [{ kind: 'freeText' as const, text: 'Walk' }] }] };
		})
	);
}

describe('claim: no live week can change what the frozen specs run or which sessions they pick', () => {
	it('with every live week renamed, reordered, moved a day on, and its tests and metcons removed, the frozen projects collect the same tests from the same sessions (rules out a spec picking from live data)', () => {
		const copy = mkdtempSync(path.join(tmpdir(), 'frozen-plan-'));
		try {
			for (const entry of ['e2e', 'src', 'plan', 'head-coach', 'data', 'package.json', 'playwright.config.ts', 'tsconfig.json']) cpSync(entry, path.join(copy, entry), { recursive: true });
			symlinkSync(path.resolve('node_modules'), path.join(copy, 'node_modules'));
			const coachWeeks = path.join(copy, 'head-coach/weeks');
			for (const name of readdirSync('plan').filter((file) => /^week-\d+\.json$/.test(file))) {
				const week = rewritten(PlanWeek.parse(JSON.parse(readFileSync(path.join('plan', name), 'utf8'))));
				for (const dir of [path.join(copy, 'plan'), coachWeeks]) writeFileSync(path.join(dir, name), JSON.stringify(week));
			}
			const run = (cwd: string, ...args: string[]) => execFileSync(process.execPath, args, { cwd, encoding: 'utf8', maxBuffer: 2 ** 26 });
			const list = (cwd: string) => run(cwd, 'node_modules/@playwright/test/cli.js', 'test', '--list', '--reporter=list', '--project=mobile-webkit', '--project=mobile-chromium', '--project=desktop-chromium');
			const listed = list(copy);
			expect(listed.split('\n').length).toBeGreaterThan(100);
			expect(listed).toBe(list(process.cwd()));
			const picked = run(copy, '--input-type=module', '-e', "const { servedPlan } = await import('./e2e/served-plan.ts'); process.stdout.write(JSON.stringify(servedPlan))");
			expect(JSON.parse(picked)).toEqual(servedPlan);
		} finally {
			rmSync(copy, { recursive: true, force: true });
		}
	}, 60_000);
});
