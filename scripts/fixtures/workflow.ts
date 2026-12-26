import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

// why: the workflow's own expressions are evaluated, not grepped; GitHub's && and || return an operand as JavaScript's do, and a missing value (a scheduled run has no inputs) compares as empty, so the subset these expressions use maps onto JavaScript
export interface Step {
	id?: string;
	name?: string;
	if?: string | boolean;
	uses?: string;
	with?: Record<string, unknown>;
	env?: Record<string, string>;
	run?: string;
	shell?: string;
	'continue-on-error'?: unknown;
}
export interface Job {
	name?: string;
	needs?: string | string[];
	if?: string | boolean;
	uses?: string;
	with?: Record<string, unknown>;
	env?: Record<string, string>;
	outputs?: Record<string, string>;
	permissions?: Record<string, string>;
	strategy?: { 'fail-fast'?: boolean; matrix?: Record<string, unknown[]> };
	steps?: Step[];
	'continue-on-error'?: unknown;
}
export interface Workflow {
	permissions?: Record<string, string>;
	jobs: Record<string, Job>;
}
export type Result = 'success' | 'failure' | 'cancelled' | 'skipped';
export interface Run {
	ref: string;
	event: string;
	inputs: Record<string, boolean | string | null>;
	payload?: object;
}
export interface Scope {
	needs?: Record<string, { result: Result; outputs: Record<string, string> }>;
	steps?: Record<string, { outcome: Result; outputs: Record<string, string> }>;
	matrix?: Record<string, unknown>;
	ok?: boolean;
	cancelled?: boolean;
}

export const workflowIn = (name: string) => parse(readFileSync(path.resolve(import.meta.dirname, '../../.github/workflows', name), 'utf8')) as Workflow;

export function evaluate(expression: string, run: Run, scope: Scope = {}): unknown {
	const js = expression
		.replace(/^\s*\$\{\{([\s\S]*)\}\}\s*$/, '$1')
		.replace(/\b(inputs|github|needs|steps|matrix|vars|secrets)((?:\.[\w-]+)+)/g, (_, root: string, rest: string) => `ctx.get(${JSON.stringify(root + rest)})`)
		.replace(/([!=])=(?!=)/g, '$1==')
		.replace(/\b(format|success|failure|cancelled|always)\(/g, 'ctx.$1(');
	const values: Record<string, unknown> = { github: { ref: run.ref, event_name: run.event, event: run.payload, token: 'fixture' }, inputs: run.inputs, needs: scope.needs, steps: scope.steps, matrix: scope.matrix, secrets: { SYNC_TOKEN: 'fixture', AI_GATEWAY_API_KEY: 'fixture' } };
	const get = (dotted: string) => dotted.split('.').reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], values) ?? '';
	const format = (template: string, ...args: unknown[]) => template.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)]));
	const { ok = true, cancelled = false } = scope;
	return new Function('ctx', `return (${js});`)({ get, format, success: () => ok && !cancelled, failure: () => !ok, cancelled: () => cancelled, always: () => true });
}
export const fill = (value: unknown, run: Run, scope?: Scope) => String(value ?? '').replace(/\$\{\{[\s\S]*?\}\}/g, (expression) => String(evaluate(expression, run, scope)));
export const fillAll = (values: Record<string, unknown> | undefined, run: Run, scope?: Scope) => Object.fromEntries(Object.entries(values ?? {}).map(([k, v]) => [k, fill(v, run, scope)]));
// why: GitHub adds success() to any condition that names no status function
export const holds = (condition: string | boolean | undefined, run: Run, scope: Scope) => {
	const text = String(condition ?? 'success()');
	return (/\b(success|failure|cancelled|always)\(/.test(text) || Boolean(evaluate('success()', run, scope))) && Boolean(evaluate(text, run, scope));
};
