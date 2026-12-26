import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { markdownAllowlist, markdownProblems } from './check-md.ts';
import { docs, prose } from './ci-scope.ts';

const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, '..', file), 'utf8');

const { on, jobs } = parse(read('.github/workflows/ci.yml')) as {
	on: { pull_request: object | null; push: { branches: string[]; 'paths-ignore': string[] } };
	jobs: { checks: { steps: { run?: string; if?: string }[] } };
};
const { ignoreCommand } = JSON.parse(read('vercel.json')) as { ignoreCommand: string };

const ciDocsPaths = on.push['paths-ignore'];
// why: git reads a plain :^x as x and all below it, with * crossing folders; only with the glob magic does * stop at a slash as it does in GitHub's filter
const vercelDocsPaths = [...ignoreCommand.matchAll(/':(\^|\(([a-z,]+)\))([^']+)'/g)].map(([, short, magic, pathspec]) => {
	if (short === '^') return /[*?[]/.test(pathspec!) ? `${pathspec} at any depth` : pathspec!;
	return [...magic!.split(',')].sort().join() === 'exclude,glob' ? pathspec! : `${pathspec} with ${magic}`;
});
const folders = (globs: string[]) => globs.map((glob) => glob.replace(/\/\*\*$/, '')).sort();

it('every pull request starts CI, docs-only ones included (rules out any paths, branches or types filter, under which ci-ok never reports and the pull request can never merge)', () => {
	expect(on).toHaveProperty('pull_request');
	expect(on.pull_request ?? {}).toEqual({});
});

it('pushes to main skip CI for exactly the docs paths that Vercel skips (rules out deploying a push nothing checked, dropping this skip along with the pull request one, or a *.md that one of them matches in every folder)', () => {
	expect(on.push.branches).toEqual(['main']);
	expect(folders(ciDocsPaths)).toEqual([...vercelDocsPaths].sort());
});

it('those paths are what scripts/ci-scope.ts calls docs, and prose is part of them (rules out a pull request skipping a job for a file that main and Vercel still build)', () => {
	expect([...docs].sort()).toEqual([...ciDocsPaths].sort());
	expect(prose.filter((glob) => !docs.includes(glob))).toEqual([]);
});

it('CI skips only paths where markdown is allowed, or top-level markdown, which policy judges on every pull request, docs-only ones included; so a stray markdown file still fails', () => {
	expect(ciDocsPaths.filter((glob) => !markdownAllowlist.includes(glob))).toEqual(['*.md']);
	expect(markdownProblems(['NOTES.md'])).toHaveLength(1);
	const policy = jobs.checks.steps.filter(({ run }) => run === 'pnpm policy');
	expect(policy).toHaveLength(1);
	expect(policy[0]!.if).not.toMatch(/needs\.scope|event_name/);
});
