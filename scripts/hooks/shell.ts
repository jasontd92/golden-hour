export interface Word {
	value: string;
	literal: boolean;
}

export interface Command {
	words: Word[];
	stdin: string[];
	writes: string[];
	piped: boolean;
}

const keywords = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', '}', 'fi', 'done']);
const wrappers = new Set(['command', 'sudo', 'env', 'nohup', 'exec', 'time', 'timeout', 'nice', 'xargs', 'find', 'caffeinate', 'watch']);
const shells = new Set(['sh', 'bash', 'zsh', 'dash']);
const interpreters = /^(python[\d.]*|node|perl|ruby|osascript|ssh|parallel)$/;

export const program = (command: Command) => command.words[0]?.value.split('/').at(-1) ?? '';

// why: quoted text and heredoc bodies are data, so a search of the raw command mistakes a sentence about `git commit` for one; substitutions run, so they are listed as commands. Throws on what it can't read, and the guard refuses that
export function parseShell(source: string): Command[] {
	const commands: Command[] = [];
	const assigned = new Map<string, Word>(process.env.HOME ? [['HOME', { value: process.env.HOME, literal: true }]] : []);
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
			list(end);
		} else {
			const name = /^\$(?:\{(\w+)\}|(\w+))/.exec(source.slice(at));
			const known = name && assigned.get(name[1] ?? name[2]!);
			if (name) at += name[0].length;
			else if (source.startsWith('${', at)) until('}');
			else at++;
			if (known?.literal) {
				word.value += known.value;
				return;
			}
			if (at === start + 1 && !/[@*#?$!-]/.test(source[at] ?? '')) {
				word.value += '$';
				return;
			}
		}
		word.literal = false;
		word.value += source.slice(start, at);
	};

	const readWord = (): Word => {
		const word: Word = { value: '', literal: true };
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
			if (expands) for (const [, inner] of body.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) commands.push(...parseShell(inner ?? ''));
			if (source[at] === '\n') at++;
		}
	};

	const closing: (string | undefined)[] = [];
	function list(end?: string) {
		closing.push(end);
		let piped = false;
		let current: Command = { words: [], stdin: [], writes: [], piped };
		const finish = () => {
			while (current.words[0] && keywords.has(current.words[0].value)) current.words.shift();
			for (let word = current.words[0]; word && /^\w+=/.test(word.value); word = current.words[0]) {
				const [name, ...value] = word.value.split('=');
				if (current.words.length === 1) assigned.set(name!, { value: value.join('='), literal: word.literal && !assigned.has(name!) });
				current.words.shift();
			}
			if (current.words.length > 0) commands.push(current);
			current = { words: [], stdin: [], writes: [], piped };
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
				current.stdin.push(readWord().value);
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
				if (redirect.includes('>') && !redirect.endsWith('>&')) current.writes.push(target.value);
			} else if (/[;&|()]/.test(char)) {
				piped = char === '|' && source[at + 1] !== '|';
				at++;
				finish();
			} else {
				const word = readWord();
				if (!(/^\d$/.test(word.value) && /[<>]/.test(source[at] ?? ''))) current.words.push(word);
			}
		}
		piped = false;
		finish();
		closing.pop();
	}
	list();
	return commands;
}

export interface Reading {
	commands: Command[];
	scripts: string[];
}

// why: `scripts` is code in a language this can't read (python -c, node -e), which the guard searches as text, so a commit made from one isn't missed
export function readCommands(source: string): Reading {
	const reading: Reading = { commands: [], scripts: [] };
	const visit = (parsed: Command[]) => {
		parsed.forEach((command, index) => {
			const nested = wrappers.has(program(command)) ? command.words.findIndex((word, i) => i > 0 && (/^(git|gh|eval)$/.test(word.value.split('/').at(-1)!) || shells.has(word.value.split('/').at(-1)!) || interpreters.test(word.value.split('/').at(-1)!))) : 0;
			const run = nested > 0 ? { ...command, words: command.words.slice(nested) } : command;
			const values = run.words.slice(1).map(({ value }) => value);
			reading.commands.push(run);
			if (program(run) === 'eval') visit(parseShell(values.join(' ')));
			else if (shells.has(program(run))) {
				const flag = values.findIndex((value) => /^-\w*c$/.test(value));
				const before = run.piped ? parsed[index - 1] : undefined;
				if (flag >= 0) visit(parseShell(values[flag + 1] ?? ''));
				else for (const script of [...run.stdin, ...(before ? [...before.stdin, ...before.words.slice(1).map(({ value }) => value)] : [])]) visit(parseShell(script));
			} else if (interpreters.test(program(run))) reading.scripts.push([...values, ...run.stdin].join('\n'));
		});
	};
	visit(parseShell(source));
	return reading;
}
