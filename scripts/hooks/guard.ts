import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { writeRecord } from '../ledger.ts';
import { hasOracleTrailer, isLocalCheck, isTestPath, oracleTrailer } from '../provenance.ts';
import { type Exemption, activeExemption, exemptionFile, exemptionInWorkingTree, hasTrailerLine } from '../sprint-exemption.ts';
import { type Command, type Word, literalWord, mentionsGuarded, parseShell, pipedInto, program, readCommands } from './shell.ts';

interface HookInput {
	cwd?: string;
	tool_input?: { command?: string };
}

export type Verdict = { allow: true } | { allow: false; reason: string };

// why: a Claude Code PreToolUse hook; the harness runs it, so a session can't talk its way past it. CI's provenance step is the backstop.
// why: `files` is every change the commit could contain and `message` every message text it could carry (from -m, -F, --trailer, -C or --amend), so neither depends on how the commit is spelled.
// why: `exemption` is the sprint exemption active in the working tree, if any; its trailer lets tests through but never a local check or the oracle trailer
export function judgeCommit(message: string, files: string[], role: string | undefined, exemption?: Exemption): Verdict {
	const local = files.filter(isLocalCheck);
	if (local.length > 0) return { allow: false, reason: `${local.join(', ')}: *.local.* checks are never committed` };
	if (role === 'oracle') return { allow: true };
	if (writesOracleTrailer(message)) return { allow: false, reason: `only the oracle session (ROLE=oracle) may write the "${oracleTrailer}" trailer` };
	const tests = files.filter(isTestPath);
	if (tests.length === 0) return { allow: true };
	if (exemption && carriesTrailer(message, exemption.trailer)) return { allow: true };
	return {
		allow: false,
		reason: `${tests.join(', ')}: committed tests, their fixtures and test config come from the oracle (pnpm oracle "<brief>"). Keep your own checks as *.local.spec.ts, which git ignores.${exemption ? ` Until ${exemption.until}, a commit with the trailer line "${exemption.trailer}" may change them (${exemptionFile}).` : ''}`
	};
}

// why: a trailer is a line of its own; a sentence that mentions it is not one. A line can also start as -m "..." or after a \n that printf expands
const writesOracleTrailer = (message: string) => hasOracleTrailer(message) || new RegExp(String.raw`(?:^|\n|\\n|-m\s*["']|--message[= ]["'])[ \t]*${oracleTrailer}[ \t]*(?:$|\r?\n|\\n|["'])`).test(message);

const carriesTrailer = (message: string, trailer: string) => hasTrailerLine(message, trailer) || new RegExp(String.raw`-m\s*["']${trailer}["']`).test(message);

interface Invocation {
	args: Word[];
	dir?: Word;
	relocated: boolean;
}

// why: a git or gh command's words after its subcommand, past the options that come before it
function invocation(command: Command, name: string, subcommand: string[], valued: string[]): Invocation | undefined {
	const args = command.words.slice(1);
	if (command.words[0]?.literal === false && args.some(({ value }) => /^(commit|push|merge)$/.test(value))) throw new Error('its program is only known when it runs');
	if (program(command) !== name) return undefined;
	let relocated = command.relocated;
	const before: Word[] = [];
	let dir: Word | undefined;
	let rest = subcommand;
	const words = command.words.slice(1);
	for (let index = 0; index < words.length; index++) {
		const word = words[index]!;
		if (word.value.startsWith('-')) {
			before.push(word);
			if (valued.includes(word.value) && words[index + 1]) before.push(words[++index]!);
			if (name === 'git' && word.value === '-C') dir = words[index];
			relocated ||= /^--(git-dir|work-tree)\b/.test(word.value);
		} else if (!word.literal) {
			throw new Error('its subcommand is only known when it runs');
		} else if (word.value === rest[0]) {
			rest = rest.slice(1);
			if (rest.length === 0) return { args: [...(name === 'gh' ? before : []), ...words.slice(index + 1)], ...(dir ? { dir } : {}), relocated };
		} else return undefined;
	}
	return undefined;
}
const gitCommand = (command: Command, subcommand: string) => invocation(command, 'git', [subcommand], ['-C', '-c', '--git-dir', '--work-tree', '--namespace']);
const ghCommand = (command: Command, ...subcommand: string[]) => invocation(command, 'gh', subcommand, ['-R', '--repo']);

// why: git's own message flags, so a message file, a reused commit and a --trailer are all read; a trailer written as `Verified-by=oracle` becomes the real trailer
function messageSources({ args }: Invocation): { files: string[]; commits: string[]; texts: string[] } {
	const files: string[] = [];
	const commits: string[] = [];
	const texts: string[] = [];
	for (let index = 0; index < args.length; index++) {
		const long = /^--(message|file|reuse-message|reedit-message|trailer)(?:=([\s\S]*))?$/.exec(args[index]!.value);
		const short = /^-[aeinopqsvz]*([mFCc])([\s\S]*)$/.exec(args[index]!.value);
		const [kind, inline] = long ? [long[1]!, long[2]] : short ? [short[1]!, short[2] || undefined] : [];
		if (!kind) continue;
		const value = inline ?? args[++index]?.value ?? '';
		if (kind === 'message' || kind === 'm') texts.push(value);
		else if (kind === 'file' || kind === 'F') files.push(value);
		else if (kind === 'trailer') texts.push(value.replace(/^([^=:]+?)\s*[=:]\s*/, '$1: '));
		else commits.push(value);
	}
	return { files: files.filter(Boolean), commits: commits.filter(Boolean), texts };
}

export function commitMessageSources(command: string): { files: string[]; commits: string[]; text: string } {
	const commit = parseShell(command).flatMap((parsed) => gitCommand(parsed, 'commit') ?? [])[0];
	const { files, commits, texts } = commit ? messageSources(commit) : { files: [], commits: [], texts: [] };
	return { files: files.filter((file) => file !== '-'), commits, text: texts.join('\n') };
}

// why: a commit with only these takes just what is staged; anything else (-a, -i, a path) can add changes that aren't
const stagedOnly = ({ args }: Invocation) => {
	for (let index = 0; index < args.length; index++) {
		const { value } = args[index]!;
		if (/^(-[nqsv]*[mFCc]|--message|--file|--trailer|--reuse-message|--reedit-message)$/.test(value)) index++;
		else if (!/^(-[nqsv]*[mF].+|-[nqsv]+|--(message|file|trailer|reuse-message|reedit-message)=.*|--quiet|--no-edit|--no-verify|--amend|--allow-empty|--signoff|--verbose)$/s.test(value)) return false;
	}
	return true;
};

const takesValue = new Set(['-t', '--subject', '-b', '--body', '-F', '--body-file', '-A', '--author-email', '--match-head-commit', '-R', '--repo']);

function mergeArguments({ args }: Invocation): { pr?: string; repo?: string } {
	let pr: string | undefined;
	let repo: string | undefined;
	for (let index = 0; index < args.length; index++) {
		const { value } = args[index]!;
		if (value === '-R' || value === '--repo') repo = args[index + 1]?.value;
		else if (value.startsWith('--repo=')) repo = value.slice('--repo='.length);
		if (takesValue.has(value)) index++;
		else if (!value.startsWith('-') && pr === undefined) pr = value;
	}
	return { ...(pr ? { pr } : {}), ...(repo ? { repo } : {}) };
}

// why: the PR a `gh pr merge` names, wherever its number, URL or branch sits among the flags; undefined means the current branch, as gh itself does
export function mergeTarget(command: string): { pr?: string; repo?: string } {
	const merge = parseShell(command).flatMap((parsed) => ghCommand(parsed, 'pr', 'merge') ?? [])[0];
	return merge ? mergeArguments(merge) : {};
}

// why: a push straight to main skips the provenance check, which reads pull requests only. `branch` is the branch checked out, which a push that names none sends
export function pushesToMain(args: readonly string[], branch: string): boolean {
	const valued = new Set(['-o', '--push-option', '--repo', '--receive-pack', '--exec']);
	const named: string[] = [];
	for (let index = 0; index < args.length; index++) {
		if (valued.has(args[index]!)) index++;
		else if (!args[index]!.startsWith('-')) named.push(args[index]!);
	}
	if (args.some((arg) => arg === '--all' || arg === '--branches' || arg === '--mirror')) return true;
	const refs = named.slice(1).length > 0 ? named.slice(1) : args.includes('--tags') ? [] : [branch];
	return refs.some((ref) => {
		const target = ref.replace(/^\+/, '').split(':').at(-1)!;
		const named = (target === 'HEAD' || target === '@' ? branch : target).replace(/^(refs\/)?heads\//, '');
		return named === 'main' || named.includes('*');
	});
}

// why: the athlete's own files; an agent's merges all pass through this hook, the athlete's merge on GitHub does not, so refusing here leaves those merges to the athlete. DESIGN-SYSTEM.md is agent-managed under DESIGN.md, so agents merge it.
export const athleteOnlyFiles: readonly string[] = ['DESIGN.md'];

export function judgeProtectedMerge(files: readonly string[]): Verdict {
	const touched = files.filter((file) => athleteOnlyFiles.includes(file));
	return touched.length === 0 ? { allow: true } : { allow: false, reason: `this PR changes ${touched.join(', ')}, which only the athlete merges; leave it open for them to merge on GitHub` };
}

const mergesByApi = (command: Command, sent: string[] = []): boolean => {
	const api = ghCommand(command, 'api');
	return api !== undefined && [...api.args.map(({ value }) => value), ...command.stdin, ...sent].some((text) => /\bpulls\/[^/\s]+\/merge\b/.test(text) || /\b(mergePullRequest|enablePullRequestAutoMerge)\b/.test(text));
};

// why: `gh api` can merge a PR without `gh pr merge`, which would skip both merge checks
export const mergesThroughApi = (command: string): boolean => parseShell(command).some((parsed) => mergesByApi(parsed));

export function judgeMerge(checks: { name: string; bucket: string }[]): Verdict {
	const blocking = checks.filter(({ bucket }) => bucket !== 'pass' && bucket !== 'skipping');
	if (checks.length === 0) return { allow: false, reason: 'no CI checks reported for this PR yet' };
	return blocking.length === 0 ? { allow: true } : { allow: false, reason: `checks not green: ${blocking.map(({ name, bucket }) => `${name} (${bucket})`).join(', ')}` };
}

interface Shell {
	run: (cmd: string, args: string[], cwd?: string) => string;
	cwd: string;
}
const lines = (text: string) => text.split('\n').filter(Boolean);
const refuse = (reason: string): Verdict => ({ allow: false, reason });

const said = ({ words, stdin }: Command) => [...words.slice(1).map(({ value }) => value.replaceAll('\\n', '\n')), ...stdin];
const onlyReads = new Set(['cat', 'head', 'tail', 'wc', 'grep', 'ls', 'test', '[', 'stat', 'echo', 'printf', 'git', 'cd']);

// why: the text a command prints, where the line itself shows it; anything else is refused, because it could carry the oracle trailer
function printed(command: Command, dir: string, earlier: Command[]): string[] {
	const [name, args] = [program(command), command.words.slice(1)];
	if (name === 'date' || (name === 'git' && args[0]?.value === 'rev-parse')) return [];
	if ((name === 'echo' || name === 'printf') && args.every(({ literal }) => literal)) return said(command);
	if (name === 'cat' && !command.expands && args.every(({ literal, value }) => literal && !value.startsWith('-'))) {
		const files = [...args.map(({ value }) => value), ...command.reads];
		if (files.length + command.stdin.length > 0) return [...command.stdin, ...files.map((file) => messageFile(file, dir, earlier))];
	}
	throw new Error('its message is only known when it runs; write the message out in the command');
}

// why: writing the message file earlier in the same command is normal, and its text is there to read when a heredoc, echo or printf wrote it
function messageFile(file: string, dir: string, earlier: Command[]): string {
	const full = path.resolve(dir, file);
	const names = (value: string) => path.resolve(dir, value) === full;
	if (earlier.some((command) => !onlyReads.has(program(command)) && command.words.slice(1).some(({ value }) => names(value)))) throw new Error(`${file} is changed earlier in the command; write the file first, then commit`);
	const writers = earlier.filter(({ writes }) => writes.some(names));
	if (writers.some(({ piped }) => piped)) throw new Error(`${file} is written by a pipeline; write the file first, then commit`);
	return [...(writers.length === 0 || existsSync(full) ? [readFileSync(full, 'utf8')] : []), ...writers.flatMap((writer) => printed(writer, dir, []))].join('\n');
}

function checkCommit(commit: Invocation, at: number, commands: Command[], dir: string, { run }: Shell): Verdict {
	const amend = commit.args.some(({ value }) => value === '--amend');
	const { files: messageFiles, commits, texts } = messageSources(commit);
	// why: a `git add` chained before this commit hasn't run yet, so whatever it could stage counts
	const mayStage = commands.slice(0, at).some((command) => program(command) === 'git' && !['status', 'diff', 'log', 'show', 'fetch', 'branch', 'rev-parse'].some((reads) => gitCommand(command, reads)));
	const git = (...args: string[]) => run('git', args, dir);
	const files = [
		...lines(git('diff', '--cached', '--name-only')),
		...(mayStage || !stagedOnly(commit) ? [...lines(git('diff', '--name-only')), ...lines(git('ls-files', '--others', '--exclude-standard'))] : []),
		...(amend ? lines(git('diff-tree', '--no-commit-id', '--name-only', '-r', '--root', 'HEAD')) : [])
	];
	const earlier = commands.slice(0, at);
	const oracle = process.env.ROLE === 'oracle';
	if (!oracle && (commit.args.some(({ unknown }) => unknown) || commands[at]!.expands)) throw new Error('its message is only known when it runs; write the message out in the command');
	const standardInput = () => [...commands[at]!.stdin, ...commands[at]!.reads.map((file) => messageFile(file, dir, earlier)), ...pipedInto(commands, at).flatMap((source) => printed(source, dir, earlier))];
	// why: the oracle may write its own trailer, so an unreadable message is no reason to refuse it
	const message = oracle ? '' : [
		...texts,
		...commit.args.flatMap(({ runs }) => runs.flatMap((command) => printed(command, dir, earlier))),
		...messageFiles.flatMap((file) => (file === '-' || file === '/dev/stdin' ? standardInput() : messageFile(file, dir, earlier))),
		...commits.map((sha) => git('show', '-s', '--format=%B', sha)),
		...(amend ? [git('show', '-s', '--format=%B', 'HEAD')] : [])
	].join('\n');
	return judgeCommit(message, [...new Set(files)], process.env.ROLE, activeExemption(exemptionInWorkingTree(git('rev-parse', '--show-toplevel').trim()), new Date()));
}

function checkMerge(merge: Invocation, dir: string, { run }: Shell): Verdict {
	const { pr, repo } = mergeArguments(merge);
	const target = [...(pr ? [pr] : []), ...(repo ? ['--repo', repo] : [])];
	const checks = JSON.parse(run('gh', ['pr', 'checks', ...target, '--json', 'name,bucket'], dir)) as { name: string; bucket: string }[];
	const verdict = judgeMerge(checks);
	return verdict.allow ? judgeProtectedMerge(lines(run('gh', ['pr', 'view', ...target, '--json', 'files', '--jq', '.files[].path'], dir))) : verdict;
}

// why: a branch switched to earlier on the line is the one HEAD will name; a word that is no branch is a file to restore
function branchAt(at: number, commands: Command[], git: (...args: string[]) => string): string {
	const exists = (name: string) => git('for-each-ref', '--format=%(refname)', `refs/heads/${name}`, `refs/remotes/origin/${name}`).trim() !== '';
	let branch = git('branch', '--show-current').trim();
	for (const command of commands.slice(0, at)) {
		const args = (gitCommand(command, 'checkout') ?? gitCommand(command, 'switch'))?.args;
		if (!args || args.some(({ value }) => value === '--')) continue;
		const made = args.findIndex(({ value }) => /^(-b|-B|-c|-C|--create|--orphan)$/.test(value));
		const target = made >= 0 ? args[made + 1] : args.find(({ value }) => !value.startsWith('-') || value === '-');
		if (target && (!target.literal || target.value === '-')) throw new Error('the branch it pushes is only known when it runs; name the branch');
		if (target && (made >= 0 || exists(target.value))) branch = target.value;
	}
	return branch;
}

function checkPush(push: Invocation, at: number, commands: Command[], dir: string, { run }: Shell): Verdict {
	const branch = branchAt(at, commands, (...args) => run('git', args, dir));
	const args = push.args.map(({ value, literal, runs }) => {
		if (literal) return value;
		const asks = runs.length === 1 ? runs[0]!.words.map((word) => word.value).join(' ') : '';
		if ((asks === 'git branch --show-current' || asks === 'git rev-parse --abbrev-ref HEAD') && /^(\$\([^)]*\)|`[^`]*`)$/.test(value)) return branch;
		if (/[$`)]/.test(value.split(':').at(-1)!)) throw new Error('the branch it pushes to is only known when it runs; name the branch');
		return value;
	});
	return pushesToMain(args, branch) ? pushToMain : { allow: true };
}

const pushToMain = refuse('main changes only through a pull request, so its tests and their source are checked; push a branch and open one');

function check(source: string, shell: Shell): Verdict {
	const { commands, scripts } = readCommands(source);
	for (const script of scripts) {
		if (/\bgit\b[^|;&]*\b(commit|push)\b|\bgh\b[^|;&]*\b(merge|mergePullRequest)\b/.test(script) && /\b(subprocess|os\.system|child_process|execSync|execFileSync|spawnSync|spawn|exec|system|qx)\b/.test(script))
			return refuse('this script may commit, push or merge where the guard cannot read it; run the git or gh command itself');
	}
	// why: a cd holds for the rest of its own shell and the subshells in it, never for the shell around it
	const places = new Map<string, Word>([['', literalWord(shell.cwd)]]);
	const place = (scope: string): Word => places.get(scope) ?? place(scope.slice(0, scope.lastIndexOf('/')));
	let exported = false;
	for (const [at, command] of commands.entries()) {
		const cwd = place(command.scope);
		exported ||= /^(export|declare|typeset)$/.test(program(command)) && command.words.some(({ value }) => /^GIT_(DIR|WORK_TREE)=/.test(value));
		const inside = (relocated: boolean, dir?: Word): string => {
			const parts = dir ? (path.isAbsolute(dir.value) ? [dir] : [cwd, dir]) : [cwd];
			if (relocated || exported || parts.some(({ literal }) => !literal)) throw new Error('its directory is only known when it runs; cd to the directory by name first');
			return path.resolve(...parts.map(({ value }) => value));
		};
		if (/^(cd|pushd|popd)$/.test(program(command))) {
			const to = command.words.slice(1).find(({ value }) => !/^-[LPe]$|^--$/.test(value)) ?? literalWord(process.env.HOME ?? '');
			const known = to.literal && to.value !== '-' && program(command) !== 'popd' && (cwd.literal || path.isAbsolute(to.value));
			if (!command.piped && !command.pipes) places.set(command.scope, { ...literalWord(path.resolve(cwd.value, to.value)), literal: known });
			continue;
		}
		const commit = gitCommand(command, 'commit');
		const push = gitCommand(command, 'push');
		const merge = ghCommand(command, 'pr', 'merge');
		let verdict: Verdict = { allow: true };
		if (commit) verdict = checkCommit(commit, at, commands, inside(commit.relocated, commit.dir), shell);
		else if (push) verdict = checkPush(push, at, commands, inside(push.relocated, push.dir), shell);
		else if (merge) verdict = checkMerge(merge, inside(false), shell);
		else if (mergesByApi(command, pipedInto(commands, at).flatMap(said))) verdict = refuse('merge a PR with `gh pr merge`, so the guard can check it');
		if (!verdict.allow) return verdict;
	}
	return { allow: true };
}

if (import.meta.main) {
	const input = JSON.parse(readFileSync(0, 'utf8')) as HookInput;
	const command = input.tool_input?.command ?? '';
	const cwd = input.cwd ?? process.cwd();
	const run: Shell['run'] = (cmd, args, dir = cwd) => execFileSync(cmd, args, { cwd: dir, encoding: 'utf8' });
	let verdict: Verdict = { allow: true };
	try {
		if (/\bgit\b|\bgh\b/.test(command)) verdict = check(command, { run, cwd });
	} catch (error) {
		// why: Claude Code only blocks on exit 2, so a guard that crashes (gh with no checks yet, no network) must refuse, not wave the command through; a command it can't parse is refused only if it could be one it guards
		if (mentionsGuarded(command)) verdict = refuse(`guard could not check this command, so it refuses it: ${(error as Error).message.split('\n')[0]}`);
	}
	if (!verdict.allow) {
		try {
			writeRecord(run('git', ['rev-parse', '--show-toplevel']).trim(), { at: new Date().toISOString(), by: 'guard', result: 'blocked', detail: verdict.reason });
		} catch {
			// why: failing to record a block must not turn it into an allow
		}
		console.error(verdict.reason);
		process.exitCode = 2;
	}
}
