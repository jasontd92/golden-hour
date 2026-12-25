import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { markdownAllowlist } from './check-md.ts';

const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, '..', file), 'utf8');

const { on } = parse(read('.github/workflows/ci.yml')) as {
	on: { pull_request: object | null; push: { branches: string[]; 'paths-ignore': string[] } };
};
const { ignoreCommand } = JSON.parse(read('vercel.json')) as { ignoreCommand: string };

const ciDocsPaths = on.push['paths-ignore'];
const vercelDocsPaths = [...ignoreCommand.matchAll(/':\^([^']+)'/g)].map(([, pathspec]) => pathspec);

it('every pull request starts CI, docs-only ones included (rules out any paths, branches or types filter, under which ci-ok never reports and the pull request can never merge)', () => {
	expect(on).toHaveProperty('pull_request');
	expect(on.pull_request ?? {}).toEqual({});
});

it('pushes to main skip CI for exactly the docs paths that Vercel skips (rules out deploying a push nothing checked, or dropping this skip along with the pull request one)', () => {
	expect(on.push.branches).toEqual(['main']);
	expect(ciDocsPaths.map((glob) => glob.replace(/\/\*\*$/, '')).sort()).toEqual([...vercelDocsPaths].sort());
});

it('CI skips only paths where markdown is allowed, so a stray markdown file still fails the policy job', () => {
	expect(ciDocsPaths.filter((glob) => !markdownAllowlist.includes(glob))).toEqual([]);
});
