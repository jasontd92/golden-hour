export interface Word {
	value: string;
	literal: boolean;
	unknown: boolean;
	runs: Command[];
}

export interface Command {
	words: Word[];
	stdin: string[];
	expands: boolean;
	reads: string[];
	writes: string[];
	piped: boolean;
	pipes: boolean;
	scope: string;
	relocated: boolean;
}

const keywords = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', '}', 'fi', 'done']);
const wrappers = new Set(['command', 'sudo', 'env', 'nohup', 'exec', 'time', 'timeout', 'nice', 'xargs', 'find', 'caffeinate', 'watch', 'stdbuf', 'setsid', 'coproc', 'doas']);
const shells = new Set(['sh', 'bash', 'zsh', 'dash']);
const interpreters = /^(python[\d.]*|node|perl|ruby|osascript|ssh|parallel)$/;

let scopes = 0;
export const literalWord = (value: string): Word => ({ value, literal: true, unknown: false, runs: [] });
const substitutions = (text: string) => [...text.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)].map(([, dollar, tick]) => dollar ?? tick ?? '');

export const program = (command: Command) => command.words[0]?.value.split('/').at(-1) ?? '';

// why: quoted text and heredoc bodies are data, so a search of the raw command mistakes a sentence about `git commit` for one; substitutions run, so they are listed as commands. Throws on what it can't read, and the guard refuses that
export function parseShell(source: string, within = ''): Command[] {
	const commands: Command[] = [];
	const assigned = new Map<string, Word>(process.env.HOME ? [['HOME', literalWord(process.env.HOME)]] : []);
	const heredocs: { delimiter: string; tabs: boolean; expands: boolean; command: Command }[] = [];
	let at = 0;

	const until = (end: string) => {
		const stop = source.indexOf(end, at);
		if (stop < 0) throw new Error(`unclosed ${end}`);
		const text = source.slice(at, stop);
		at = stop + end.length;
		return text;
	};

	const expansion = (word: Word) => {
		const start = at;
		if (source.startsWith('$((', at)) {
			at += 3;
			until('))');
		} else if (source.startsWith('$(', at) || source[at] === '`') {
			const end = source[at] === '`' ? '`' : ')';
			at += end === ')' ? 2 : 1;
			const from = commands.length;
			list(end);
			word.runs.push(...commands.slice(from));
		} else {
			const name = /^\$(?:\{(\w+)\}|(\w+))/.exec(source.slice(at));
			const known = name && assigned.get(name[1] ?? name[2]!);
			if (name) at += name[0].length;
			else if (source.startsWith('${', at)) for (const inner of substitutions(until('}'))) commands.push(...parseShell(inner, nested()));
			else at++;
			if (known) {
				word.value += known.value;
				word.literal &&= known.literal;
				word.unknown ||= known.unknown;
				word.runs.push(...known.runs);
				return;
			}
			if (at === start + 1 && !/[@*#?$!-]/.test(source[at] ?? '')) {
				word.value += '$';
				return;
			}
			word.unknown = true;
		}
		word.literal = false;
		word.value += source.slice(start, at);
	};

	const readWord = (): Word => {
		const word = literalWord('');
		while (at < source.length && !/[\s;&|()<>]/.test(source[at]!)) {
			const char = source[at]!;
			if (char === "'") {
				at++;
				word.value += until("'");
			} else if (source.startsWith("$'", at)) {
				at += 2;
				while (source[at] !== "'") {
					if (at >= source.length) throw new Error("unclosed '");
					if (source[at] === '\\') {
						word.value += source[at + 1] === 'n' ? '\n' : (source[at + 1] ?? '');
						at += 2;
					} else word.value += source[at++];
				}
				at++;
			} else if (char === '"') {
				at++;
				while (source[at] !== '"') {
					if (at >= source.length) throw new Error('unclosed "');
					if (source[at] === '\\') {
						const next = source[at + 1] ?? '';
						word.value += next === '\n' ? '' : /["\\$`]/.test(next) ? next : `\\${next}`;
						at += 2;
					} else if (source[at] === '$' || source[at] === '`') expansion(word);
					else word.value += source[at++];
				}
				at++;
			} else if (char === '\\') {
				if (source[at + 1] !== '\n') word.value += source[at + 1] ?? '';
				at += 2;
			} else if (char === '$' || char === '`') {
				if (char === '`' && closing.at(-1) === '`') break;
				expansion(word);
			} else {
				word.value += char === '~' && word.value === '' && /[/\s]|$/.test(source[at + 1] ?? '') ? (process.env.HOME ?? '~') : char;
				at++;
			}
		}
		return word;
	};

	const readHeredocs = () => {
		for (const { delimiter, tabs, expands, command } of heredocs.splice(0)) {
			const lines: string[] = [];
			for (;;) {
				if (at >= source.length) throw new Error(`unclosed heredoc ${delimiter}`);
				const stop = source.indexOf('\n', at);
				const line = source.slice(at, stop < 0 ? source.length : stop);
				if ((tabs ? line.replace(/^\t+/, '') : line) === delimiter) {
					at += line.length;
					break;
				}
				lines.push(line);
				at = stop < 0 ? source.length : stop + 1;
			}
			const body = lines.join('\n');
			command.stdin.push(body);
			if (expands) for (const inner of substitutions(body)) commands.push(...parseShell(inner, nested()));
			command.expands ||= expands && /(^|[^\\])(\$[A-Za-z_{(]|`)/.test(body);
			if (source[at] === '\n') at++;
		}
	};

	const closing: (string | undefined)[] = [];
	const scope = [within];
	const nested = () => `${scope.at(-1)}/${scopes++}`;
	function list(end?: string) {
		const depth = scope.length;
		if (end) scope.push(nested());
		closing.push(end);
		let piped = false;
		const blank = (): Command => ({ words: [], stdin: [], expands: false, reads: [], writes: [], piped, pipes: false, scope: scope.at(-1)!, relocated: false });
		let current = blank();
		const finish = () => {
			while (current.words[0] && (keywords.has(current.words[0].value) || current.words[0].value === 'function')) if (current.words.shift()!.value === 'function') current.words.shift();
			for (let word = current.words[0]; word && /^\w+=/.test(word.value); word = current.words[0]) {
				const [name, ...value] = word.value.split('=');
				if (current.words.length === 1) assigned.set(name!, { ...word, value: value.join('='), literal: word.literal && !assigned.has(name!), unknown: word.unknown || assigned.has(name!) });
				current.relocated ||= /^GIT_(DIR|WORK_TREE)$/.test(name!);
				current.words.shift();
			}
			if (current.words.length > 0) commands.push(current);
			current = blank();
		};
		for (;;) {
			if (at >= source.length) {
				if (end) throw new Error(`unclosed ${end}`);
				if (heredocs.length > 0) throw new Error('unclosed heredoc');
				break;
			}
			const char = source[at]!;
			if (char === end) {
				at++;
				break;
			}
			if (char === '\n') {
				at++;
				readHeredocs();
				piped = false;
				finish();
			} else if (/\s/.test(char)) at++;
			else if (source.startsWith('\\\n', at)) at += 2;
			else if (char === '#') at = source.indexOf('\n', at) < 0 ? source.length : source.indexOf('\n', at);
			else if (source.startsWith('<<<', at)) {
				at += 3;
				while (source[at] === ' ') at++;
				const text = readWord();
				current.stdin.push(text.value);
				current.expands ||= !text.literal;
			} else if (source.startsWith('<<', at)) {
				at += 2;
				const tabs = source[at] === '-';
				if (tabs) at++;
				while (source[at] === ' ') at++;
				const expands = !/["'\\]/.test(source[at] ?? '');
				heredocs.push({ delimiter: readWord().value, tabs, expands, command: current });
			} else if (/^[<>]\(/.test(source.slice(at))) {
				at += 2;
				list(')');
			} else if (/^(&?>>?[&|]?|<&?)/.test(source.slice(at))) {
				const [redirect] = /^(&?>>?[&|]?|<&?)/.exec(source.slice(at))!;
				at += redirect.length;
				while (source[at] === ' ') at++;
				const target = readWord();
				if (redirect === '<') current.reads.push(target.value);
				else if (redirect.includes('>') && !redirect.endsWith('>&')) current.writes.push(target.value);
			} else if (/[;&|()]/.test(char)) {
				const double = source[at + 1] === char && char !== '(' && char !== ')';
				piped = char === '|' && !double;
				current.pipes = piped;
				at += double ? 2 : 1;
				if (piped && source[at] === '&') at++;
				finish();
				if (char === '(') scope.push(nested());
				else if (char === ')' && scope.length > depth + (end ? 1 : 0)) scope.pop();
				current.scope = scope.at(-1)!;
			} else {
				const word = readWord();
				if (!(/^\d$/.test(word.value) && /[<>]/.test(source[at] ?? ''))) current.words.push(word);
			}
		}
		piped = false;
		finish();
		scope.length = depth;
		closing.pop();
	}
	list();
	return commands;
}

export const mentionsGuarded = (text: string) => /\bgit\b[^|;&]*\b(commit|push)\b|\bgh\b[^|;&]*(\bmerge|AutoMerge)/.test(text);

// why: everything earlier in the pipeline, since a filter such as cat can pass the text along
export function pipedInto(commands: Command[], index: number): Command[] {
	const sources: Command[] = [];
	for (let at = index; commands[at]?.piped; ) {
		at = commands.findLastIndex((command, i) => i < at && command.pipes && command.scope === commands[index]!.scope);
		if (at < 0) break;
		sources.unshift(commands[at]!);
	}
	return sources;
}

export interface Reading {
	commands: Command[];
	scripts: string[];
}

// why: `scripts` is code in a language this can't read (python -c, node -e), which the guard searches as text, so a commit made from one isn't missed
export function readCommands(source: string): Reading {
	const reading: Reading = { commands: [], scripts: [] };
	const named = (word: Word) => word.value.split('/').at(-1)!;
	const visit = (parsed: Command[]) => {
		parsed.forEach((command, index) => {
			const inner = wrappers.has(program(command)) ? command.words.findIndex((word, i) => i > 0 && (/^(git|gh|eval)$/.test(named(word)) || shells.has(named(word)) || interpreters.test(named(word)))) : 0;
			const before = command.words.slice(0, Math.max(inner, 0));
			const run = { ...command, words: command.words.slice(before.length), relocated: command.relocated || before.some(({ value }) => /^(-C|--chdir\b.*|GIT_(DIR|WORK_TREE)=.*)$/.test(value)) };
			const args = run.words.slice(1);
			const values = args.map(({ value }) => value);
			// why: a script it can't read is refused only if it speaks of a guarded command, so `eval "$(ssh-agent)"` still runs
			const script = (words: Word[]) => {
				const text = words.map(({ value }) => value).join(' ');
				if (words.some(({ literal }) => !literal) && mentionsGuarded(text)) throw new Error('it runs a script that is only known when it runs');
				if (words.every(({ literal }) => literal)) visit(parseShell(text, `${run.scope}/${scopes++}`));
			};
			reading.commands.push(run);
			if (program(run) === 'eval') script(args);
			else if (program(run) === 'trap') script(args.slice(0, 1));
			else if (shells.has(program(run))) {
				const flag = values.findIndex((value) => /^-\w*c$/.test(value));
				if (flag >= 0) script(args.slice(flag + 1, flag + 2));
				else for (const text of [...run.stdin, ...pipedInto(parsed, index).flatMap((source) => [...source.stdin, ...source.words.slice(1).map(({ value }) => value)])]) visit(parseShell(text, `${run.scope}/${scopes++}`));
			} else if (interpreters.test(program(run))) reading.scripts.push([...values, ...run.stdin].join('\n'));
		});
	};
	visit(parseShell(source));
	return reading;
}
