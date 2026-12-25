import path from 'node:path';
import { listRepoFiles, report } from './repo-files.ts';

export const markdownAllowlist = [
	'README.md',
	'AGENTS.md',
	'DESIGN.md',
	'DESIGN-SYSTEM.md',
	'CLAUDE.md',
	'.claude/agents/**',
	'.claude/rules/**',
	'data/README.md',
	'data/normalized/REPORT.md',
	'team/**',
	'profiles/**',
	'prompts/**',
	'.sprint/**',
	// why: generated from evals/coach/results.jsonl by every eval run, not written by hand; it is not gated fresh in pnpm check because the coach tick runs that gate and a published week re-grades old rounds
	'evals/coach/LEADERBOARD.md'
];

export function markdownProblems(files: string[]): string[] {
	const stray = files.filter(
		(file) =>
			/\.(md|markdown|mdx)$/i.test(file) &&
			!markdownAllowlist.some((glob) => path.posix.matchesGlob(file, glob))
	);
	return stray.map(
		(file) =>
			`${file}: markdown is allowed only in ${markdownAllowlist.join(', ')}. Stale prose anchors agents; express the intent as a name, type, lint rule or test instead, or delete the file.`
	);
}

if (import.meta.main) report(markdownProblems(listRepoFiles()), 'check-md: ok');
