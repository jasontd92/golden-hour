import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { judgeProtectedMerge, mergesThroughApi } from './guard.ts';

// why: real changed-file lists (gh pr view --json files), so the claims are judged on what gh actually reports
const prFiles = JSON.parse(readFileSync(new URL('../fixtures/oracle/pr-files.json', import.meta.url), 'utf8')) as Record<string, string[]>;
const checksFixture = (name: string) => readFileSync(new URL(`../fixtures/oracle/${name}`, import.meta.url), 'utf8');

describe('claim 1: judgeProtectedMerge refuses a PR that changes DESIGN.md at the repo root, and allows DESIGN-SYSTEM.md (agent-managed)', () => {
	it('refuses a PR touching both (real design-split files), naming DESIGN.md and not DESIGN-SYSTEM.md; rules out a guard that lets DESIGN-SYSTEM.md excuse the whole PR, or still lists it as protected', () => {
		const verdict = judgeProtectedMerge(prFiles['design-split']!);
		expect(verdict.allow).toBe(false);
		if (!verdict.allow) {
			expect(verdict.reason).toMatch(/(^|[^-\w])DESIGN\.md/);
			expect(verdict.reason).not.toContain('DESIGN-SYSTEM.md');
		}
	});

	it('refuses real PR #65 (DESIGN.md alone) and real PR #59 (DESIGN.md among 56 files), naming DESIGN.md and not DESIGN-SYSTEM.md; rules out checking only the first file or a fixed reason that lists both', () => {
		for (const files of [prFiles['65']!, prFiles['59']!]) {
			const verdict = judgeProtectedMerge(files);
			expect(verdict.allow).toBe(false);
			if (!verdict.allow) {
				expect(verdict.reason).toContain('DESIGN.md');
				expect(verdict.reason).not.toContain('DESIGN-SYSTEM.md');
			}
		}
	});

	it('allows DESIGN-SYSTEM.md alone and with other files; rules out the old rule that refused it, or a prefix match on "DESIGN"', () => {
		expect(judgeProtectedMerge(['DESIGN-SYSTEM.md'])).toEqual({ allow: true });
		expect(judgeProtectedMerge(['src/lib/ui/tokens.css', 'DESIGN-SYSTEM.md', 'src/lib/ui/Mark.svelte'])).toEqual({ allow: true });
	});

	it('allows real PR #89 (no design file) and an empty file list; rules out refusing every merge', () => {
		expect(judgeProtectedMerge(prFiles['89']!)).toEqual({ allow: true });
		expect(judgeProtectedMerge([])).toEqual({ allow: true });
	});

	it.each([
		['docs/DESIGN.md'],
		['src/DESIGN.md'],
		['DESIGN.md.bak'],
		['DESIGN.md.orig'],
		['src/DESIGN-SYSTEM.md'],
		['DESIGN-SYSTEM.md.orig'],
		['NOT-DESIGN.md']
	])('allows %s, which is not a repo-root design file; rules out a substring, suffix or basename match', (file) => {
		expect(judgeProtectedMerge(['README.md', file])).toEqual({ allow: true });
	});
});

describe('claim 3: mergesThroughApi spots a PR merge through gh api', () => {
	it.each([
		'gh api -X PUT repos/jasontd92/golden-hour/pulls/91/merge',
		'gh api repos/jasontd92/golden-hour/pulls/91/merge -X PUT -f merge_method=squash',
		'gh api --method PUT repos/jasontd92/golden-hour/pulls/91/merge',
		'gh api /repos/jasontd92/golden-hour/pulls/91/merge --method PUT',
		'gh api -X PUT "repos/jasontd92/golden-hour/pulls/91/merge" -f merge_method=merge',
		'cd repo && gh api -X PUT repos/jasontd92/golden-hour/pulls/91/merge'
	])('is true for %s; rules out matching only one flag order, the leading-slash path or an unchained command', (command) => {
		expect(mergesThroughApi(command)).toBe(true);
	});

	it.each([
		'gh api repos/jasontd92/golden-hour/pulls/91/reviews',
		'gh api repos/jasontd92/golden-hour/pulls/91',
		'gh api repos/jasontd92/golden-hour/pulls/91/files --jq ".[].filename"',
		'gh api repos/jasontd92/golden-hour/pulls',
		'echo repos/jasontd92/golden-hour/pulls/91/merge',
		'grep -n pulls/91/merge notes.txt',
		'gh pr view 91'
	])('is false for %s; rules out refusing every gh api pulls call, or any text that mentions the merge path', (command) => {
		expect(mergesThroughApi(command)).toBe(false);
	});
});

describe('claims 2 and 3 through the hook (stdin JSON, exit 2 refuses)', () => {
	const dir = mkdtempSync(path.join(tmpdir(), 'guard-protected-'));
	afterAll(() => rmSync(dir, { recursive: true, force: true }));
	const repo = path.join(dir, 'repo');
	const bin = path.join(dir, 'bin');
	mkdirSync(repo, { recursive: true });
	mkdirSync(bin, { recursive: true });
	spawnSync('git', ['init', '-q'], { cwd: repo });
	// why: a stand-in gh that answers each subcommand as real gh would (checks as JSON; changed files as paths for --jq or --name-only, JSON otherwise), logs every call, and can be made to fail on the files query
	writeFileSync(
		path.join(bin, 'gh'),
		[
			'#!/bin/sh',
			`echo "$@" >> "${dir}/gh-log"`,
			'case "$*" in',
			`  "pr checks"*) cat "${dir}/checks.json" ;;`,
			`  *--jq*|*--name-only*) [ -f "${dir}/files-fail" ] && exit 1; cat "${dir}/files.txt" ;;`,
			`  "pr view"*) [ -f "${dir}/files-fail" ] && exit 1; cat "${dir}/files.json" ;;`,
			`  "api "*) [ -f "${dir}/files-fail" ] && exit 1; cat "${dir}/files-api.json" ;;`,
			'  *) exit 1 ;;',
			'esac',
			''
		].join('\n')
	);
	chmodSync(path.join(bin, 'gh'), 0o755);

	const setup = (checks: string, files: string[]) => {
		writeFileSync(path.join(dir, 'checks.json'), checksFixture(checks));
		writeFileSync(path.join(dir, 'files.txt'), files.map((file) => `${file}\n`).join(''));
		writeFileSync(path.join(dir, 'files.json'), JSON.stringify({ files: files.map((file) => ({ path: file, additions: 1, deletions: 0 })) }));
		writeFileSync(path.join(dir, 'files-api.json'), JSON.stringify(files.map((filename) => ({ filename, status: 'modified' }))));
	};
	const calls = () => (existsSync(path.join(dir, 'gh-log')) ? readFileSync(path.join(dir, 'gh-log'), 'utf8').split('\n').filter(Boolean) : []);
	const hook = (command: string) => {
		const { ROLE: _role, ...rest } = process.env;
		return spawnSync('node', [path.resolve('scripts/hooks/guard.ts')], {
			input: JSON.stringify({ cwd: repo, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }),
			encoding: 'utf8',
			env: { ...rest, PATH: `${bin}:${process.env.PATH}` }
		});
	};
	beforeEach(() => {
		rmSync(path.join(dir, 'gh-log'), { force: true });
		rmSync(path.join(dir, 'files-fail'), { force: true });
	});

	it('claim 2: refuses gh pr merge, exit 2 naming DESIGN.md only, when checks are green (real PR #27) but the PR changes DESIGN.md and DESIGN-SYSTEM.md (real design-split files), and asks gh about PR 91\'s files; rules out a guard that stops at green checks, reads the current branch\'s files, or still names DESIGN-SYSTEM.md', () => {
		setup('pr-checks-27.json', prFiles['design-split']!);
		const blocked = hook('gh pr merge 91 --squash --delete-branch');
		expect(blocked.status).toBe(2);
		expect(blocked.stderr).not.toContain('DESIGN-SYSTEM.md');
		expect(blocked.stderr).toMatch(/(^|[^-\w])DESIGN\.md/);
		const fileCalls = calls().filter((call) => !call.startsWith('pr checks'));
		expect(fileCalls.length).toBeGreaterThan(0);
		expect(fileCalls.some((call) => /\b91\b/.test(call))).toBe(true);
	});

	it('claim 2: refuses green-checked real PR #65 (DESIGN.md alone), exit 2 naming DESIGN.md', () => {
		setup('pr-checks-27.json', prFiles['65']!);
		const blocked = hook('gh pr merge 65 --merge');
		expect(blocked.status).toBe(2);
		expect(blocked.stderr).toContain('DESIGN.md');
	});

	it('claim 2: still allows a green-checked PR with no protected file (real PR #89, and docs/DESIGN.md + DESIGN.md.bak), exit 0; rules out refusing every merge once the files are read', () => {
		setup('pr-checks-27.json', prFiles['89']!);
		expect(hook('gh pr merge 89 --squash').status).toBe(0);
		setup('pr-checks-27.json', ['docs/DESIGN.md', 'DESIGN.md.bak', 'src/lib/ui/tokens.css']);
		expect(hook('gh pr merge 89 --squash').status).toBe(0);
	});

	it('claim 2: allows a green-checked PR that changes DESIGN-SYSTEM.md (alone, and with code), exit 0; rules out the hook path keeping its own copy of the old protected list', () => {
		setup('pr-checks-27.json', ['DESIGN-SYSTEM.md']);
		expect(hook('gh pr merge 92 --squash').status).toBe(0);
		setup('pr-checks-27.json', ['DESIGN-SYSTEM.md', 'src/lib/ui/tokens.css', 'AGENTS.md']);
		expect(hook('gh pr merge 92 --squash').status).toBe(0);
	});

	it('claim 2: red checks (real PR #35) still refuse, exit 2 naming the failing checks, with or without a protected file; rules out the files check replacing the checks verdict', () => {
		for (const files of [prFiles['89']!, prFiles['design-split']!]) {
			setup('pr-checks-35.json', files);
			const blocked = hook('gh pr merge 35 --squash');
			expect(blocked.status).toBe(2);
			for (const name of ['checks', 'evidence', 'e2e']) expect(blocked.stderr).toContain(name);
		}
	});

	it('claim 2: looks up the files in the repo named by -R; rules out checking the same PR number in the wrong repo', () => {
		setup('pr-checks-27.json', prFiles['89']!);
		expect(hook('gh pr merge 91 -R jasontd92/golden-hour --squash').status).toBe(0);
		const fileCalls = calls().filter((call) => !call.startsWith('pr checks'));
		expect(fileCalls.length).toBeGreaterThan(0);
		expect(fileCalls.every((call) => call.includes('jasontd92/golden-hour'))).toBe(true);
	});

	it('claim 2: refuses (exit 2) when gh cannot list the PR\'s files, even with green checks; rules out a failed lookup waving the merge through', () => {
		setup('pr-checks-27.json', prFiles['89']!);
		writeFileSync(path.join(dir, 'files-fail'), '');
		expect(hook('gh pr merge 89 --squash').status).toBe(2);
	});

	it.each(['gh api -X PUT repos/jasontd92/golden-hour/pulls/91/merge', 'gh api repos/jasontd92/golden-hour/pulls/91/merge --method PUT -f merge_method=squash'])(
		'claim 3: refuses %s, exit 2 with a reason; rules out gh api skipping both merge checks',
		(command) => {
			setup('pr-checks-27.json', prFiles['89']!);
			const blocked = hook(command);
			expect(blocked.status).toBe(2);
			expect(blocked.stderr.trim().length).toBeGreaterThan(0);
		}
	);

	it.each(['gh api repos/jasontd92/golden-hour/pulls/91/reviews', 'gh api repos/jasontd92/golden-hour/pulls/91', 'echo repos/jasontd92/golden-hour/pulls/91/merge'])('claim 3: allows %s, exit 0; rules out refusing every gh api call', (command) => {
		expect(hook(command).status).toBe(0);
	});
});
