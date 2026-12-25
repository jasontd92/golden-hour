import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { mutants, verdict, type Failure } from './sync-mutants.ts';

const property = 'the server ends with exactly the client\'s non-undone entries, whatever the network does';
const wrongData: Failure = { test: property, message: 'Error: Property failed after 3 tests\nGot AssertionError: [server] the server holds…' };
const killed = { kind: 'assertion', tags: ['[server] in property'], line: 'AssertionError: [server] the server holds…' };
const uncounted: [string, Failure][] = [
	['a crash inside the property', { test: property, message: 'Error: Property failed after 1 tests\nGot TypeError: x is undefined' }],
	['a crash in a scripted test', { test: 'positive control', message: 'Error: No log entry 1 to change.' }],
	['an undefined name', { test: 'positive control', message: 'ReferenceError: isSessionRecord is not defined' }],
	['an assertion without a tag', { test: 'runs reach the server', message: 'AssertionError: expected 3 to be 4' }],
	['an assertion with an unknown tag', { test: 'positive control', message: 'AssertionError: [mystery] x' }],
	['a crash that only quotes a tagged assertion', { test: 'positive control', message: 'TypeError: cannot read AssertionError: [server] x' }]
];

const undefinedNameCodes = new Set([2304, 2503, 2552, 2580, 2584, 18004]);
const libs = new Map<string, ts.SourceFile | undefined>();
// why: an unresolved import still declares its name, so the mutated file and the standard library are enough to find the undeclared ones
function brokenNames(file: string, text: string): string[] {
	const options: ts.CompilerOptions = { noResolve: true, types: [], target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'] };
	const host = ts.createCompilerHost(options);
	const fromDisk = host.getSourceFile.bind(host);
	host.getSourceFile = (name, target) => {
		if (name === file) return ts.createSourceFile(name, text, target);
		if (!libs.has(name)) libs.set(name, fromDisk(name, target));
		return libs.get(name);
	};
	const program = ts.createProgram([file], options, host);
	const source = program.getSourceFile(file)!;
	return [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source).filter(({ code }) => undefinedNameCodes.has(code))].map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'));
}

describe('sync mutation proof', () => {
	it('a tagged data assertion that failed is a kill (rules out a proof that can never pass)', () => {
		expect(verdict([wrongData], 1)).toEqual(killed);
	});

	it.each(uncounted)('%s beside a tagged failure leaves it a kill, in either order, and is not named as the cause (rules out needing every failure tagged, or reading only the first)', (_, other) => {
		expect(verdict([wrongData, other], 1)).toEqual(killed);
		expect(verdict([other, wrongData], 1)).toEqual(killed);
	});

	it('untagged failures and crashes never count, alone or together (rules out any red run being a kill)', () => {
		for (const [name, failure] of uncounted) expect(verdict([failure], 1).kind, name).toBe('crashed');
		expect(verdict(uncounted.map(([, failure]) => failure), 1).kind).toBe('crashed');
		expect(verdict([], 1).kind).toBe('crashed');
	});

	it('every mutant still applies to the code it names', () => {
		for (const mutant of mutants) expect(readFileSync(mutant.file, 'utf8'), mutant.name).toMatch(mutant.search);
	});

	it('every mutant parses and uses only names its file has, and the one that used isSessionRecord without importing it would be caught (rules out a ReferenceError that surfaces as a tagged failure and counts as a kill)', () => {
		const namesIn = (mutant: (typeof mutants)[number], replace = mutant.replace) => brokenNames(mutant.file, readFileSync(mutant.file, 'utf8').replace(mutant.search, replace));
		const sessions = mutants.find((m) => m.name === 'still-pending check treats session records as never pending')!;
		expect(namesIn(sessions, 'return stored.filter((s, i) => s?.pending && !isSessionRecord(s.record) && s.record')).toEqual([expect.stringContaining("'isSessionRecord'")]);
		for (const mutant of mutants) expect(namesIn(mutant), mutant.name).toEqual([]);
	}, 60_000);
});
