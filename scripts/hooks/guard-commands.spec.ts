import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { type Commit, hasOracleTrailer, isTestPath, provenanceProblems } from '../provenance.ts';

const trailer = 'Verified-by: oracle';
const root = mkdtempSync(path.join(tmpdir(), 'guard-commands-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const bin = path.join(root, 'bin');
mkdirSync(bin);
writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\nexit 1\n');
chmodSync(path.join(bin, 'gh'), 0o755);
writeFileSync(path.join(root, '.gitconfig'), '[user]\n\tname = t\n\temail = t@t\n[commit]\n\tgpgsign = false\n[core]\n\teditor = true\n');
const { ROLE: _role, ...inherited } = process.env;
const env = { ...inherited, HOME: root, GIT_CONFIG_GLOBAL: path.join(root, '.gitconfig'), GIT_CONFIG_NOSYSTEM: '1', PATH: `${bin}:${process.env.PATH}` };
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

// why: `tests` has a test staged, `source` has source staged beside an unstaged and an untracked test, `main` has main checked out; local main and feat are both ahead of the remote, so any push that reaches main moves it
const template = path.join(root, 'template');
const seed = path.join(template, 'tests');
mkdirSync(path.join(seed, 'scripts'), { recursive: true });
git(template, 'init', '-q', '--bare', '--template=', '-b', 'main', 'remote.git');
git(path.join(template, 'remote.git'), 'config', 'receive.denyDeleteCurrent', 'ignore');
git(seed, 'init', '-q', '--template=', '-b', 'main');
git(seed, 'remote', 'add', 'origin', '../remote.git');
for (const file of ['scripts/a.ts', 'scripts/a.spec.ts']) writeFileSync(path.join(seed, file), 'one\n');
git(seed, 'add', '-A');
git(seed, 'commit', '-qm', 'init');
git(seed, 'push', '-qu', 'origin', 'main');
git(seed, 'commit', '-q', '--allow-empty', '-m', 'main ahead');
git(seed, 'checkout', '-qb', 'feat');
git(seed, 'commit', '-q', '--allow-empty', '-m', 'feat ahead');
cpSync(seed, path.join(template, 'source'), { recursive: true });
cpSync(seed, path.join(template, 'main'), { recursive: true });
git(path.join(template, 'main'), 'checkout', '-q', 'main');
writeFileSync(path.join(seed, 'scripts/a.spec.ts'), 'weakened\n');
git(seed, 'add', '-A');
const sourceRepo = path.join(template, 'source');
writeFileSync(path.join(sourceRepo, 'scripts/a.ts'), 'two\n');
git(sourceRepo, 'add', '-A');
writeFileSync(path.join(sourceRepo, 'scripts/a.spec.ts'), 'weakened\n');
writeFileSync(path.join(sourceRepo, 'scripts/new.spec.ts'), 'new\n');
writeFileSync(path.join(sourceRepo, 'plain.txt'), 'fix: x\n');
writeFileSync(path.join(sourceRepo, 'trailer.txt'), `fix: x\n\n${trailer}\n`);

type Repo = 'tests' | 'source' | 'main';
let copies = 0;
const world = () => {
	const copy = path.join(root, `world-${copies++}`);
	cpSync(template, copy, { recursive: true });
	return copy;
};

const start = (file: string, args: string[], cwd: string, input: string, extra: Record<string, string> = {}) =>
	new Promise<{ status: number; stderr: string }>((resolve) => {
		const child = execFile(file, args, { cwd, env: { ...env, ...extra }, timeout: 20_000 }, (error, _stdout, stderr) => resolve({ status: error ? (typeof error.code === 'number' ? error.code : -1) : 0, stderr }));
		child.stdin!.on('error', () => undefined);
		child.stdin!.end(input);
	});

const guard = (command: string, cwd: string, extra: Record<string, string> = {}) => start('node', [path.resolve('scripts/hooks/guard.ts')], cwd, JSON.stringify({ cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }), extra);
const judge = (command: string, repo: Repo, extra?: Record<string, string>) => guard(command, path.join(world(), repo), extra);

const tip = (cwd: string, ref: string) => {
	try {
		return git(cwd, 'rev-parse', '-q', '--verify', ref);
	} catch {
		return 'gone';
	}
};

// why: what the line really does, by running it in a copy; a row whose command does not do what its test claims fails here, before the guard is asked
const effect = async (command: string, repo: Repo, home?: Repo) => {
	const copy = world();
	const heads = () => (['tests', 'source', 'main'] as const).map((name) => ({ cwd: path.join(copy, name), head: tip(path.join(copy, name), 'HEAD') }));
	const before = heads();
	const remote = path.join(copy, 'remote.git');
	const remoteMain = tip(remote, 'refs/heads/main');
	await start('bash', ['-c', command], path.join(copy, repo), '', home && { HOME: path.join(copy, home) });
	const moved = heads().filter(({ head }, index) => head !== before[index]!.head);
	return {
		committed: moved.length > 0,
		tests: moved.flatMap(({ cwd }) => git(cwd, 'show', '--format=', '--name-only', 'HEAD').split('\n').filter(isTestPath)),
		trailer: moved.some(({ cwd }) => hasOracleTrailer(git(cwd, 'show', '-s', '--format=%B', 'HEAD'))),
		pushedMain: tip(remote, 'refs/heads/main') !== remoteMain
	};
};

const commitsTest = async (command: string, repo: Repo) => {
	expect((await effect(command, repo)).tests, 'control: the line really commits a test').not.toEqual([]);
	const { status, stderr } = await judge(command, repo);
	expect(status, stderr).toBe(2);
	expect(stderr.trim()).not.toBe('');
};
const allowed = async (command: string, repo: Repo) => {
	const { status, stderr } = await judge(command, repo);
	expect(status, stderr).toBe(0);
};

const commit = 'git commit -m x';

describe.concurrent('claim 1: text that only mentions a guarded command is allowed, with a test staged that any real commit would trip on', () => {
	const agents = readFileSync('AGENTS.md', 'utf8');
	const history = JSON.parse(readFileSync(new URL('../fixtures/oracle/commits.json', import.meta.url), 'utf8')) as Commit[];
	const quoting = history.find(({ sha }) => sha.startsWith('8b1b6ff'))!.message;

	it.each([
		['this repo\'s AGENTS.md in a heredoc', `cat > notes.md <<'EOF'\n${agents}\nEOF`],
		['a heredoc with commands on their own lines', `cat > notes.md <<'EOF'\n${commit}\ngit push origin main\ngh pr merge 3\n${trailer}\nEOF`],
		['two heredocs on one line', `cat <<'A' <<'B'\n${commit}\nA\ngit push origin main\nB`],
		['a search pattern', `grep -rnE "git commit|gh pr merge" scripts; rg 'git push origin main' docs`],
		['a git search pattern', `git log --oneline --grep "git commit" && git log --grep="${trailer}"`],
		['a PR body', 'gh pr create --title "guard" --body "refuses git commit; git push origin main && gh pr merge 3"'],
		['a PR body from a quoted heredoc with backticks and an apostrophe', `gh pr create --title x --body "$(cat <<'EOF'\n- \`${commit}\` && \`git push origin main\`\n- it's \`gh pr merge which\`\n\n${trailer}\nEOF\n)"`],
		['a comment', 'gh pr checks 3 # then gh pr merge 3 && git push origin main'],
		['echo, in a loop', `for f in a b; do echo "next: ${commit} $f"; done`],
		['a script that prints it', `python3 -c "print('git commit, then git push origin main')"`],
		['a git subcommand that only starts with commit or takes push as an argument', 'git commit-tree HEAD^{tree} -m x && git help commit && git config push.default simple']
	])('allows %s; rules out matching the raw text', async (_, command) => {
		await allowed(command, 'tests');
	});

	// why: the four words come from the blocks recorded in verification/runs, where prose after "gh pr merge" was taken for a PR
	it.each(['which', 'command', 'exit', 'of'])('allows gh pr checks %s and a body saying "gh pr merge %s"; rules out reading prose as a merge', async (word) => {
		await allowed(`gh pr checks ${word}`, 'tests');
		await allowed(`gh pr comment 3 --body "gh pr merge ${word}"`, 'tests');
	});

	it('allows a commit whose message (real 8b1b6ff) mentions the trailer mid-sentence, typed or from a file written on the line; rules out a substring match on the message', async () => {
		expect(quoting).toContain(trailer);
		for (const command of [`git commit -F - <<'EOF'\n${quoting}\nEOF`, `cat > m.txt <<'EOF'\n${quoting}\nEOF\ngit commit -F m.txt`]) {
			expect((await effect(command, 'source')).committed).toBe(true);
			await allowed(command, 'source');
		}
	});

	it('allows the trailer in another command beside a commit; rules out judging the whole line as the message', async () => {
		await allowed(`grep -rn "${trailer}" scripts; echo "${trailer}" > other.txt; git commit -F plain.txt`, 'source');
	});
});

describe.concurrent('claim 2: a commit is judged however the line runs it (each line is run, and does commit the staged test)', () => {
	it.each([
		['&&', `true && ${commit}`],
		['||', `false || ${commit}`],
		[';', `true; ${commit}`],
		['&', `true & ${commit}`],
		['a newline', `true\n${commit}`],
		['a line after a comment', `true # it's fine\n${commit}`],
		['a line after a heredoc holding an apostrophe', `cat > n.md <<'EOF'\nit's\nEOF\n${commit}`],
		['output piped away', `${commit} 2>&1 | tail -3`],
		['a leading redirect', `> log ${commit}`],
		['a subshell', `(cd . && ${commit})`],
		['a group', `{ ${commit}; }`],
		['$( )', `out=$(${commit})`],
		['$( ) in double quotes', `echo "done: $(${commit})"`],
		['backticks', `echo \`${commit}\``],
		['$( ) in an unquoted heredoc', `cat <<EOF\n$(${commit})\nEOF`],
		['<( )', `cat <(${commit})`],
		['for', `for i in 1; do ${commit}; done`],
		['a while condition', `while ${commit}; do :; done`],
		['until', `until ${commit}; do :; done`],
		['then', `if true; then ${commit}; fi`],
		['else', `if false; then :; else\n  ${commit}\nfi`],
		['an if condition', `if ! ${commit}; then :; fi`],
		['case', `case x in\n  x) ${commit} ;;\nesac`],
		['a function f()', `f() { ${commit}; }; f`],
		['a function keyword', `function f { ${commit}; }; f`],
		['sh -c', `sh -c '${commit}'`],
		['bash -ec, by path', `/bin/bash -ec "true && ${commit}"`],
		['sh -c in sh -c', `sh -c "sh -c '${commit}'"`],
		['eval', `eval '${commit}'`],
		['eval of a substitution', `eval "$(echo ${commit})"`],
		['env', `env A=b ${commit}`],
		['env sh -c', `/usr/bin/env sh -c '${commit}'`],
		['an assignment before it', `A=b ${commit}`],
		['xargs', 'echo x | xargs git commit -m'],
		['xargs -I', `echo x | xargs -I{} git commit -m {}`],
		['find -exec', `find scripts/a.ts -exec ${commit} \\;`],
		['a pipe into sh', `echo '${commit}' | sh`],
		['a pipe through a filter into sh', `echo '${commit}' | cat | sh`],
		['a heredoc into bash', `bash <<'EOF'\n${commit}\nEOF`],
		['a heredoc piped into bash', `cat <<'EOF' | bash\n${commit}\nEOF`],
		['<<<', `bash <<< '${commit}'`],
		['lines continued between words', 'git \\\n  commit \\\n  -m x'],
		['a line continued after &&', `true && \\\n  ${commit}`],
		['a line continued inside a word', 'git comm\\\nit -m x'],
		['git options first', 'git --no-pager -c user.name=x commit -m x'],
		['a path to git found by a substitution', '$(command -v git) commit -m x'],
		['a variable subcommand', 'sub=commit; git $sub -m x'],
		['a subcommand from a substitution', 'git $(echo commit) -m x'],
		['python', `python3 -c "import subprocess; subprocess.run(['git', 'commit', '-m', 'x'])"`]
	])('refuses a commit run by %s; rules out reading only the first command, or only plain text', async (_, command) => {
		await commitsTest(command, 'tests');
	});

	it('refuses a commit or push in a line it cannot parse, and allows an unparseable line that could be neither; rules out a parse error waving the line through, or refusing everything', async () => {
		for (const command of ['git commit -m "never closed', `${commit} <<EOF\nnever ends`, "git push origin 'feat"]) expect((await judge(command, 'source')).status, command).toBe(2);
		await allowed('git status "never closed', 'tests');
	});
});

describe.concurrent('claim 3: a commit or push is judged in the directory it runs in', () => {
	it.each([
		['cd', `cd ../tests && ${commit}`],
		['cd twice', `cd scripts; cd ../../tests; ${commit}`],
		['cd to a variable set on the line', `d=../tests; cd "$d" && ${commit}`],
		['cd in sh -c', `sh -c 'cd ../tests && ${commit}'`],
		['cd in a subshell', `(cd ../tests && ${commit})`],
		['pushd', `pushd ../tests && ${commit}`],
		['git -C', 'git -C ../tests commit -m x'],
		['git -C twice', 'git -C .. -C tests commit -m x'],
		['--git-dir and --work-tree', 'git --git-dir=../tests/.git --work-tree=../tests commit -m x']
	])('refuses a commit of the test staged in the other checkout, reached by %s; rules out judging the session\'s checkout', async (_, command) => {
		await commitsTest(command, 'source');
	});

	it.each([
		['a subshell', `(cd ../source && ls); ${commit}`],
		['a substitution', `there=$(cd ../source && pwd); ${commit}`],
		['sh -c', `sh -c 'cd ../source'; ${commit}`],
		['a pipeline', `cd ../source | cat; ${commit}`]
	])('refuses a commit of the test staged here after a cd inside %s, which does not move the line; rules out letting every cd carry on', async (_, command) => {
		await commitsTest(command, 'tests');
	});

	it.each(['cd ../source && git commit -m x', 'git -C ../source commit -m x'])('allows %s, a source-only commit there, though a test is staged here; rules out judging both checkouts', async (command) => {
		expect(await effect(command, 'tests')).toMatchObject({ committed: true, tests: [] });
		await allowed(command, 'tests');
	});

	it('refuses a bare push from a checkout on main, by cd and by git -C, and allows one from main\'s session into a checkout on feat', async () => {
		for (const command of ['cd ../main && git push origin HEAD', 'git -C ../main push origin HEAD']) {
			expect((await effect(command, 'source')).pushedMain).toBe(true);
			expect((await judge(command, 'source')).status, command).toBe(2);
		}
		await allowed('cd ../source && git push origin HEAD', 'main');
	});

	it.each(['cd "$SOMEWHERE" && git commit -m x', 'git -C "$SOMEWHERE" commit -m x', 'cd "$(git rev-parse --show-toplevel)" && git commit -m x', 'cd "$SOMEWHERE"; cd sub; git commit -m x', 'for d in ../source; do git -C $d commit -m x; done', 'cd "$SOMEWHERE" && git push origin feat'])(
		'refuses %s, whose directory is known only at run time; rules out falling back to the session\'s checkout',
		async (command) => {
			expect((await judge(command, 'source')).status).toBe(2);
		}
	);

	it('allows a commit once an absolute cd follows an unknown one; rules out one unknown directory refusing the rest of the line', async () => {
		const copy = world();
		const { status, stderr } = await guard(`cd "$SOMEWHERE"; cd ${path.join(copy, 'source')} && ${commit}`, path.join(copy, 'tests'));
		expect(status, stderr).toBe(0);
	});
});

describe.concurrent('claim 4: unstaged and untracked tests count only when something could add them', () => {
	it.each([
		commit,
		'git commit -q -s -m x',
		'git commit -qm x',
		'git commit --no-verify -m x',
		'git commit -m "add the -a flag"',
		'git commit -m "-a"',
		'git commit -F plain.txt',
		`git status && git diff --stat; git log -1; ${commit}`,
		`echo 'git add -A' && ${commit}`,
		`${commit} && git add -A`
	])('allows %s, which commits only the staged source; rules out counting every changed file, or reading flags inside the message', async (command) => {
		expect(await effect(command, 'source')).toMatchObject({ committed: true, tests: [] });
		await allowed(command, 'source');
	});

	it.each([
		'git commit -am x',
		'git commit -qam x',
		'git commit --all -m x',
		'git commit -m x scripts/a.spec.ts',
		'git commit -m x -- scripts/a.spec.ts',
		'git commit --only scripts/a.spec.ts -m x',
		`git add -A && ${commit}`,
		`git add scripts/new.spec.ts\ngit status\n${commit}`,
		`git -C . add . && ${commit}`,
		`git stage scripts/new.spec.ts; ${commit}`,
		`git rm -qf scripts/a.spec.ts && ${commit}`,
		`sh -c 'git add -A' && ${commit}`,
		`ls scripts/*.ts | xargs git add && ${commit}`
	])('refuses %s, which does commit a test not staged yet; rules out reading only the index', async (command) => {
		await commitsTest(command, 'source');
	});
});

describe.concurrent('claim 5: the oracle trailer is caught wherever the message comes from (each line is run, and does write it)', () => {
	const body = `fix: x\n\n${trailer}`;
	const printed = `printf 'fix: x\\n\\n${trailer}\\n'`;

	it.each([
		['a second -m', `git commit -m x -m "${trailer}"`],
		['a multi-line -m', `git commit -m "${body}"`],
		["$'...'", `git commit -m $'fix: x\\n\\n${trailer}'`],
		['a variable', `m="${body}"; git commit -m "$m"`],
		['a printf substitution', `git commit -m "$(${printed})"`],
		['a heredoc substitution', `git commit -m "$(cat <<'EOF'\n${body}\nEOF\n)"`],
		['a file read by a substitution', 'git commit -m "$(cat trailer.txt)"'],
		['--trailer', 'git commit -m x --trailer Verified-by=oracle'],
		['a heredoc on -F -', `git commit -F - <<'EOF'\n${body}\nEOF`],
		['a pipe into -F -', `${printed} | git commit -F -`],
		['a file piped into -F -', 'cat trailer.txt | git commit -F -'],
		['a file redirected into -F -', 'git commit -F - < trailer.txt'],
		['-F <file>', 'git commit -qF trailer.txt'],
		['a file a heredoc wrote earlier on the line', `cat > m.txt <<'EOF'\n${body}\nEOF\ngit commit -F m.txt`],
		['a file printf wrote earlier on the line', `${printed} > m.txt && git commit -F m.txt`],
		['a file appended to earlier on the line', `printf '\\n${trailer}\\n' >> plain.txt; git commit -F plain.txt`],
		['an existing file cp replaced earlier on the line', 'cp trailer.txt plain.txt && git commit -F plain.txt'],
		['an existing file tee replaced earlier on the line', `${printed} | tee plain.txt; git commit -F plain.txt`],
		['an existing file sed rewrote earlier on the line', 'sed s/x/y/ trailer.txt > plain.txt && git commit -F plain.txt']
	])('refuses it from %s; rules out reading only -m, or the file as it was before the line ran', async (_, command) => {
		expect((await effect(command, 'source')).trailer, 'control: the line really writes the trailer').toBe(true);
		expect((await judge(command, 'source')).status).toBe(2);
	});

	it.each(['git commit -F missing.txt', 'git commit -F "$FILE"', 'git commit -m "$MESSAGE"', 'curl -s example.test > m.txt; git commit -F m.txt'])('refuses %s, whose message it cannot read; rules out treating an unreadable message as a clean one', async (command) => {
		expect((await judge(command, 'source')).status).toBe(2);
	});

	it.each([
		`git commit -F - <<'EOF'\nfix: x\n\nplain body\nEOF`,
		`git commit -m "$(cat <<'EOF'\nfix: x\n\nplain body\nEOF\n)"`,
		`cat > m.txt <<'EOF'\nfix: x\nEOF\ngit commit -F m.txt`,
		"echo 'fix: x' > plain.txt && git commit -F plain.txt"
	])('allows %j, the same routes without the trailer; rules out refusing the route', async (command) => {
		expect(await effect(command, 'source')).toMatchObject({ committed: true, trailer: false });
		await allowed(command, 'source');
	});
});

describe.concurrent('claim 6: main changes only through a pull request', () => {
	it.each([
		['source', 'git push origin main'],
		['source', 'git push -u origin main 2>&1 | tail -2'],
		['source', 'git push --force origin "main"'],
		['source', 'git push origin HEAD:main'],
		['source', 'git push origin +feat:refs/heads/main'],
		['source', 'git push origin feat main'],
		['source', 'git push origin --delete main'],
		['source', 'git push origin :main'],
		['source', 'git push --all origin'],
		['source', 'git push --mirror origin'],
		['source', 'git push -o ci.skip origin main || git push ../remote.git main'],
		['source', "sh -c 'git push origin main'"],
		['source', 'b=main; git push origin "$b"'],
		['source', 'git push origin "HEAD:$(echo main)"'],
		['source', 'git stash -q; git checkout -q main && git push origin HEAD'],
		['main', 'git push origin'],
		['main', 'git push -u origin HEAD'],
		['main', 'git push origin @'],
		['main', 'git push origin "$(git branch --show-current)"'],
		['main', 'git -c push.default=current push']
	] as const)('from the %s checkout, refuses %s, which does move the remote main; rules out matching only "push origin main"', async (repo, command) => {
		expect((await effect(command, repo)).pushedMain, 'control: the line really moves main').toBe(true);
		const { status, stderr } = await judge(command, repo);
		expect(status, stderr).toBe(2);
	});

	it.each([
		['source', 'git push'],
		['source', 'git push -u origin HEAD'],
		['source', 'git push --force-with-lease origin feat 2>&1 | tail -2'],
		['source', 'git push origin fix/main main-2 maintenance'],
		['source', 'git push origin main:feat'],
		['source', 'git push origin feat && gh pr create --base main --title x --body y'],
		['source', 'git fetch origin main && git push origin feat'],
		['main', 'git push origin feat'],
		['main', 'git push origin HEAD:feat'],
		['main', 'git push --tags']
	] as const)('from the %s checkout, allows %s, which leaves the remote main alone; rules out matching "main" anywhere, or refusing every push from main', async (repo, command) => {
		expect((await effect(command, repo)).pushedMain).toBe(false);
		await allowed(command, repo);
	});

	it.each([
		`gh api graphql -f query='mutation { mergePullRequest(input: {pullRequestId: "x"}) { clientMutationId } }'`,
		`gh api graphql -f id=x -f query='mutation($id: ID!) { enablePullRequestAutoMerge(input: {pullRequestId: $id}) { clientMutationId } }'`,
		`gh api graphql --input - <<'EOF'\n{"query":"mutation { mergePullRequest(input: {}) { clientMutationId } }"}\nEOF`,
		`echo '{"query":"mutation { mergePullRequest(input: {}) { clientMutationId } }"}' | gh api graphql --input -`
	])('refuses %s; rules out watching only the REST merge path', async (command) => {
		expect((await judge(command, 'source')).status).toBe(2);
	});

	it.each([
		`gh api graphql -f query='query { repository(owner: "o", name: "r") { pullRequest(number: 3) { mergeable reviewThreads(first: 5) { nodes { id } } } } }'`,
		`gh api graphql -f query='mutation { resolveReviewThread(input: {threadId: "x"}) { thread { id } } }'`,
		'grep -rn mergePullRequest scripts; gh pr view 3'
	])('allows %s; rules out refusing every GraphQL call, mutation, or mention of the name', async (command) => {
		await allowed(command, 'source');
	});
});

describe('claim 7: *.local.e2e.ts is a local check', () => {
	// why: the name comes from a recorded block, where it was refused as a committed test instead of as a local check
	const local = 'e2e/search-tap.local.e2e.ts';

	it('git ignores it by this repo\'s .gitignore, and not the committed e2e beside it; rules out ignoring only *.local.spec.ts, or every e2e', () => {
		const repo = path.join(world(), 'source');
		cpSync('.gitignore', path.join(repo, '.gitignore'));
		expect(git(repo, 'check-ignore', local, 'e2e/x.local.spec.ts').split('\n')).toEqual([local, 'e2e/x.local.spec.ts']);
		expect(() => git(repo, 'check-ignore', 'e2e/search-tap.e2e.ts')).toThrow();
	});

	it('the guard refuses it force-staged, even for the oracle with its trailer, and still lets the oracle commit a real e2e; rules out treating it as an ordinary test', async () => {
		for (const [file, status] of [[local, 2], ['e2e/search-tap.e2e.ts', 0]] as const) {
			const repo = path.join(world(), 'source');
			mkdirSync(path.join(repo, 'e2e'));
			writeFileSync(path.join(repo, file), 'x\n');
			git(repo, 'add', '-f', file);
			const result = await guard(`git commit -m x -m "${trailer}"`, repo, { ROLE: 'oracle' });
			expect(result.status, result.stderr).toBe(status);
			if (status === 2) expect(result.stderr).toContain(local);
		}
	});

	it('provenance flags it once, with or without the trailer; rules out the trailer excusing it, or reporting it as both local and a test', () => {
		for (const message of ['chore: x\n', `test: x\n\n${trailer}\n`]) {
			const problems = provenanceProblems([{ sha: 'a'.repeat(40), parents: 1, message, files: ['src/lib/plan.ts', local] }]);
			expect(problems).toHaveLength(1);
			expect(problems[0]).toContain(local);
		}
	});
});

describe.concurrent('claim 8: a commit or push cannot slip past by a trap, a relocated git, a directory left again, or another spelling of main', () => {
	it.each([
		['tests', 'a trap', `trap '${commit}' EXIT`],
		['tests', 'a trap set before other work', `trap "${commit}" EXIT; git status`],
		['source', 'GIT_DIR= before it', `GIT_DIR=../tests/.git ${commit}`],
		['source', 'GIT_DIR and GIT_WORK_TREE before it', `GIT_DIR=../tests/.git GIT_WORK_TREE=../tests ${commit}`],
		['source', 'an exported GIT_DIR', `export GIT_DIR=../tests/.git; ${commit}`],
		['source', 'env GIT_DIR=', `env GIT_DIR=../tests/.git ${commit}`],
		['source', 'env -C', `env -C ../tests ${commit}`],
		['tests', 'popd back to here', `pushd ../source && popd && ${commit}`],
		['source', 'popd back to the other checkout', `cd ../tests && pushd ../source && popd && ${commit}`],
		['tests', 'cd - back to here', `cd ../source; cd -; ${commit}`]
	] as const)('from the %s checkout, refuses a commit of a staged test by %s; rules out taking a trap for text, or judging a checkout the commit does not land in', async (repo, _, command) => {
		await commitsTest(command, repo);
	});

	it.each([`cd; ${commit}`, `cd && ${commit}`])('refuses %s when home is the checkout with the test staged; rules out reading a bare cd as staying put', async (command) => {
		expect((await effect(command, 'source', 'tests')).tests, 'control: the line really commits a test').not.toEqual([]);
		const copy = world();
		const { status, stderr } = await guard(command, path.join(copy, 'source'), { HOME: path.join(copy, 'tests') });
		expect(status, stderr).toBe(2);
	});

	it.each([
		'git push origin heads/main',
		'git push origin feat:heads/main',
		"git push origin 'refs/heads/*'",
		"git push origin 'refs/heads/*:refs/heads/*'",
		"git push origin 'refs/heads/ma*:refs/heads/ma*'"
	])('refuses %s, which does move the remote main; rules out comparing the destination only with main and refs/heads/main', async (command) => {
		expect((await effect(command, 'source')).pushedMain, 'control: the line really moves main').toBe(true);
		const { status, stderr } = await judge(command, 'source');
		expect(status, stderr).toBe(2);
	});
});

describe.concurrent('claim 9: everyday lines stay allowed', () => {
	it.each([
		['source', 'git push -u origin "$(git branch --show-current)"', 'feat'],
		['main', 'git checkout -b new && git push -u origin HEAD', 'new']
	] as const)('from the %s checkout, allows %s, which pushes only %s; rules out refusing every substitution, or judging the branch before the line switched', async (repo, command, branch) => {
		const copy = world();
		const remote = path.join(copy, 'remote.git');
		const main = tip(remote, 'refs/heads/main');
		await start('bash', ['-c', command], path.join(copy, repo), '');
		expect(tip(remote, `refs/heads/${branch}`), 'control: the line really pushes the branch').not.toBe('gone');
		expect(tip(remote, 'refs/heads/main')).toBe(main);
		await allowed(command, repo);
	});

	it.each([
		['a message in a quoted heredoc', `git commit -m "$(cat <<'EOF'\nfix(guard): read \`git push origin main\` as text\n\n- "quoted" words, $HOME and $(whoami) stay as typed\nEOF\n)"`],
		["a commit after eval of a tool's environment", `eval "$(some-tool env)"; ${commit}`],
		['a message file a quoted heredoc wrote', `mkdir -p tmp && cat > tmp/m.txt <<'EOF'\nfix: x\n\n- "quoted" words, $HOME and $(whoami) stay as typed\nEOF\ngit status --short && git commit -F tmp/m.txt`]
	])('allows %s; rules out refusing whatever holds a substitution', async (_, command) => {
		expect(await effect(command, 'source')).toMatchObject({ committed: true, tests: [], trailer: false });
		await allowed(command, 'source');
	});

	it('still refuses a staged test committed after that eval; rules out an unreadable eval ending the check', async () => {
		await commitsTest(`eval "$(some-tool env)"; ${commit}`, 'tests');
	});
});

describe.concurrent('claim 10: only the oracle may commit with a message the guard cannot read, and nobody may commit a local check', () => {
	const unreadable = ['git commit -m "$MESSAGE"', 'git commit -F "$FILE"', 'git commit -m "$(some-tool message)"'];

	it.each(unreadable)('%s is allowed for the oracle, with source or a test staged, and refused for an implementer with only source staged; rules out one answer for both roles', async (command) => {
		for (const repo of ['source', 'tests'] as const) {
			const { status, stderr } = await judge(command, repo, { ROLE: 'oracle' });
			expect(status, `${repo}: ${stderr}`).toBe(0);
		}
		expect((await judge(command, 'source')).status).toBe(2);
	});

	it.each(['scripts/a.local.spec.ts', 'e2e/a.local.e2e.ts'])("%s, force-staged, is refused by name for both, whether or not the message can be read; rules out the oracle's exemption covering local checks", async (file) => {
		const repo = path.join(world(), 'source');
		mkdirSync(path.join(repo, path.dirname(file)), { recursive: true });
		writeFileSync(path.join(repo, file), 'x\n');
		git(repo, 'add', '-f', file);
		const oracle = { ROLE: 'oracle' };
		const cases: [string, Record<string, string>][] = [[commit, {}], [`git commit -m x -m "${trailer}"`, oracle], ...unreadable.map((line): [string, Record<string, string>] => [line, oracle])];
		for (const [command, extra] of cases) {
			const { status, stderr } = await guard(command, repo, extra);
			expect(status, command).toBe(2);
			expect(stderr, command).toContain(file);
		}
	});
});
