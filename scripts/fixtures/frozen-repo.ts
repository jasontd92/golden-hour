import { cpSync, mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '../..');

// why: the athlete and the coach rewrite head-coach/ every night, so a spec that needs one takes the copy served on 2026-12-16: the coach's week 2 and its calendar
export const frozenHeadCoach = path.join(repo, 'scripts/fixtures/served-2026-12-16/head-coach');

// why: the coach's scripts read head-coach/ from the working directory; this is a working directory whose head-coach/ is frozen and safe to write, with the rest of the repo linked in
export function frozenRepo(): string {
	const dir = mkdtempSync(path.join(tmpdir(), 'frozen-repo-'));
	for (const name of ['evals', 'plan', 'profiles', 'prompts', 'schemas', 'scripts', 'team']) symlinkSync(path.join(repo, name), path.join(dir, name));
	cpSync(frozenHeadCoach, path.join(dir, 'head-coach'), { recursive: true });
	return dir;
}
