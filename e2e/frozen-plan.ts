import path from 'node:path';
import type { Plugin } from 'vite';

// why: the coach writes head-coach/ unattended and a person may regenerate plan/, so the specs about the app's behaviour are built from, and pick their sessions from, this one frozen copy: the block plan of 2026-12-18 and a coach who has written week 2 only (the real 2026-12-08 rewrite and a few failures around it). Week 4 is the coach's own week as served on 2026-12-21 (setups, steady bike and runs, a couplet before rows; session-guide.e2e.ts); it sits in plan/ so the coach's frozen history stays as it is. The holds of both weeks (plank, L-sit) are written as holdSets, as the live weeks were rewritten on 2026-12-24. What the coach writes next is proved by e2e/live.e2e.ts on the live build
export const frozenDirs = { '/plan/': '/e2e/fixtures/plan/', '/head-coach/': '/e2e/fixtures/coach/' } as const;

export const frozenLoaders: Record<string, string[]> = {
	'src/lib/server/plan.ts': ['/plan/week-*.json', '/head-coach/weeks/week-*.json'],
	'src/lib/server/coach.ts': ['/head-coach/decisions.jsonl', '/head-coach/changes/*.json', '/head-coach/weeks/week-*.json'],
	'src/routes/rules/+page.server.ts': ['../../../plan/rules.json']
};

const frozen = (source: string) => Object.entries(frozenDirs).reduce((out, [live, copy]) => out.replace(new RegExp(`^(\\.\\.)?(/\\.\\.)*${live}`), copy), source);

export function redirectLoader(loader: string, code: string): string {
	let out = code;
	for (const source of frozenLoaders[loader] ?? []) {
		const literal = `'${source}'`;
		// why: a loader that moved or renamed a source would otherwise build silently against live data and the specs would test whatever the coach wrote last
		if (!out.includes(literal)) throw new Error(`${loader} no longer reads ${literal}; point e2e/frozen-plan.ts at its new source`);
		out = out.replaceAll(literal, `'${frozen(source)}'`);
	}
	return out;
}

// why: catches what the list above cannot know: a new loader, or a listed one that moved to another file
export function refuseLive(file: string): void {
	if (Object.keys(frozenDirs).some((live) => `/${file}`.startsWith(live))) throw new Error(`the frozen e2e build read the live ${file}; add its loader to e2e/frozen-plan.ts`);
}

export function frozenPlan(root = process.cwd()): Plugin {
	const fileOf = (id: string) => path.relative(root, id.split('?')[0]!).split(path.sep).join('/');
	return {
		name: 'e2e-frozen-plan',
		enforce: 'pre',
		load(id) {
			refuseLive(fileOf(id));
		},
		transform(code, id) {
			const loader = fileOf(id);
			return loader in frozenLoaders ? { code: redirectLoader(loader, code), map: null } : undefined;
		}
	};
}
