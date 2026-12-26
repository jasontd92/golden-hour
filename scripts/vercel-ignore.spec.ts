import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const { ignoreCommand } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../vercel.json'), 'utf8')) as {
	ignoreCommand: string;
};

let repo: string;

function commit(files: Record<string, string>): string {
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
		writeFileSync(path.join(repo, file), text);
	}
	const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
	git('add', '.');
	git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--no-gpg-sign', '-m', 'c');
	return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
}

// why: Vercel skips the build on exit 0 and builds on exit 1
function vercelBuilds(previousSha?: string): boolean {
	const env = { ...process.env, VERCEL_GIT_PREVIOUS_SHA: previousSha ?? '' };
	const { status } = spawnSync('sh', ['-c', ignoreCommand], { cwd: repo, env });
	expect([0, 1]).toContain(status);
	return status === 1;
}

it('the ignoreCommand fits the 256-character limit in the vercel.json schema', () => {
	expect(ignoreCommand.length).toBeLessThanOrEqual(256);
});

describe('vercel ignoreCommand', () => {
	afterEach(() => rmSync(repo, { recursive: true, force: true }));

	function freshRepo(): string {
		repo = mkdtempSync(path.join(tmpdir(), 'vercel-ignore-'));
		execFileSync('git', ['init', '-q'], { cwd: repo });
		return commit({ 'src/app.ts': 'a', '.sprint/tracker.md': 'a' });
	}

	it('skips a commit that only touches docs paths', () => {
		freshRepo();
		commit({ '.sprint/tracker.md': 'b', 'team/x.md': 'b', 'profiles/p.md': 'b' });
		expect(vercelBuilds()).toBe(false);
	});

	it('skips a commit that only touches the hand-written READMEs', () => {
		freshRepo();
		commit({ 'README.md': 'b', 'data/README.md': 'b' });
		expect(vercelBuilds()).toBe(false);
	});

	it('skips a commit that only touches top-level markdown, as CI does (rules out skipping README.md alone)', () => {
		freshRepo();
		commit({ 'AGENTS.md': 'b', 'CLAUDE.md': 'b', 'DESIGN.md': 'b', 'DESIGN-SYSTEM.md': 'b' });
		expect(vercelBuilds()).toBe(false);
	});

	// why: in a git pathspec * crosses folders unless the glob magic is on
	it.each(['data/normalized/REPORT.md', 'evals/coach/LEADERBOARD.md', 'src/README.md', '.claude/agents/oracle.md'])('builds a commit that touches only %s (rules out a *.md that matches in every folder)', (file) => {
		freshRepo();
		commit({ [file]: 'b' });
		expect(vercelBuilds()).toBe(true);
	});

	it('builds a commit that deletes code beside a change to top-level markdown (rules out reading only what was added)', () => {
		freshRepo();
		rmSync(path.join(repo, 'src/app.ts'));
		commit({ 'AGENTS.md': 'b' });
		expect(vercelBuilds()).toBe(true);
	});

	// why: prompts/ used to be a docs path here; the unattended coach runs on prompts/head-coach.md, so a change to it must pass CI, and ci-docs-skip.spec.ts keeps CI's docs paths equal to these
	it('builds a commit that touches only the coach\'s prompt (rules out a prompt change reaching the unattended coach unchecked)', () => {
		freshRepo();
		commit({ 'prompts/head-coach.md': 'b' });
		expect(vercelBuilds()).toBe(true);
	});

	it('builds a commit that touches code, even alongside docs', () => {
		freshRepo();
		commit({ 'src/app.ts': 'b', '.sprint/tracker.md': 'b' });
		expect(vercelBuilds()).toBe(true);
	});

	it('builds a root file change such as vercel.json itself', () => {
		freshRepo();
		commit({ 'vercel.json': '{}' });
		expect(vercelBuilds()).toBe(true);
	});

	it('builds a push of code then docs, diffing from the last deployed commit', () => {
		const deployed = freshRepo();
		commit({ 'src/app.ts': 'b' });
		commit({ '.sprint/tracker.md': 'b' });
		expect(vercelBuilds(deployed)).toBe(true);
	});

	it('skips a multi-commit push that only touches docs since the last deploy', () => {
		const deployed = freshRepo();
		commit({ '.sprint/tracker.md': 'b' });
		commit({ 'team/x.md': 'b' });
		expect(vercelBuilds(deployed)).toBe(false);
	});

	it('builds when the last deployed commit is outside the shallow clone', () => {
		freshRepo();
		commit({ '.sprint/tracker.md': 'b' });
		expect(vercelBuilds('0123456789abcdef0123456789abcdef01234567')).toBe(true);
	});
});
