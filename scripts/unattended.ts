import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { escapesDir } from './escapes.ts';
import { report } from './repo-files.ts';

// why: one list of everything that acts with nobody watching, so a defect on it can hold it (pnpm ledger gate), its rules are proven, and its risk is judged again whenever it can reach further
export const unattendedFile = 'verification/unattended.json';
export const workflowsDir = '.github/workflows';

const Proof = z.strictObject({ file: z.string(), test: z.string().min(30) });
export const UnattendedPath = z.strictObject({
	does: z.string().min(1),
	risk: z.enum(['low', 'medium', 'high']),
	why: z.string().min(1),
	reviewed: z.iso.date(),
	workflow: z.string(),
	triggers: z.array(z.string()),
	writes: z.array(z.string()),
	secrets: z.array(z.string()),
	files: z.array(z.string()).min(1),
	// why: closure is "whatever it keeps or writes, the app can load"; satisfiable is "whatever it is asked for has a valid answer". The coach tick broke both, each provable in about a second without a model
	proofs: z.strictObject({ closure: Proof, satisfiable: Proof }).optional()
});
export type UnattendedPath = z.infer<typeof UnattendedPath>;
export type Unattended = Record<string, UnattendedPath>;

export const readUnattended = (root = '.'): Unattended => z.record(z.string(), UnattendedPath).parse(JSON.parse(readFileSync(path.join(root, unattendedFile), 'utf8')));

export interface Reach {
	triggers: string[];
	writes: string[];
	secrets: string[];
}

// why: a person starts each of these (a push to main is a merge); any other trigger, known or new, counts as unattended. A listed path states all of its triggers, cron times included, because how often it runs is part of its risk
const startedByAPerson = ['pull_request', 'push', 'workflow_dispatch', 'workflow_call'];

type Permissions = string | Record<string, string> | null | undefined;
const written = (permissions: Permissions): string[] => {
	if (typeof permissions === 'string') return permissions === 'write-all' ? ['all'] : [];
	return Object.entries(permissions ?? {}).flatMap(([scope, level]) => (level === 'write' ? [scope] : []));
};
const sorted = (values: string[]) => [...new Set(values)].sort();

export function reachOf(workflow: string): Reach {
	const { on, permissions, jobs = {} } = parse(workflow) as { on?: string | string[] | Record<string, unknown>; permissions?: Permissions; jobs?: Record<string, { permissions?: Permissions; secrets?: unknown }> };
	const events = typeof on === 'string' ? [on] : Array.isArray(on) ? on : Object.entries(on ?? {}).flatMap(([event, config]) => (event === 'schedule' && Array.isArray(config) ? config.map(({ cron }: { cron: string }) => `schedule ${cron}`) : [event]));
	const perJob = Object.values(jobs).map((job) => job.permissions);
	// why: a job that states no permissions gets the repository's default token, which can write
	const unstated = permissions === undefined && (perJob.length === 0 || perJob.includes(undefined)) ? ['default'] : [];
	// why: a name worked out at run time (secrets[x], toJSON(secrets)) could be any of them
	const uses = [...workflow.matchAll(/\$\{\{[\s\S]*?\}\}/g)].flatMap(([expression]) => [...expression.matchAll(/\bsecrets\b(?:\.([\w-]+)|\[\s*'([^']+)'\s*\])?/gi)].map((m) => (m[1] ?? m[2] ?? 'any').replace(/^any$/i, 'any')));
	const secrets = [...uses, ...(Object.values(jobs).some((job) => job.secrets === 'inherit') ? ['any'] : [])];
	return {
		triggers: sorted(events),
		writes: sorted([...written(permissions), ...perJob.flatMap(written), ...unstated]),
		secrets: sorted(secrets.filter((name) => name !== 'GITHUB_TOKEN'))
	};
}

const unattendedTriggers = (reach: Reach) => reach.triggers.filter((event) => !startedByAPerson.includes(event));
const acts = (reach: Reach) => unattendedTriggers(reach).length > 0 && (reach.writes.length > 0 || reach.secrets.length > 0);

// why: the gate counts only as a step that can stop the job: not a comment, not "|| true", not a step that is switched off or allowed to fail
const runsGate = (workflow: string, name: string): boolean => {
	const { jobs = {} } = parse(workflow) as { jobs?: Record<string, { 'continue-on-error'?: unknown; steps?: { run?: string; if?: unknown; 'continue-on-error'?: unknown }[] }> };
	return Object.values(jobs).some((job) => !job['continue-on-error'] && job.steps?.some((step) => step.run?.trim() === `node scripts/ledger.ts gate ${name}` && !step['continue-on-error'] && !/^(\$\{\{\s*)?false\b/.test(String(step.if ?? ''))));
};

const provenBy = (text: string | undefined, test: string): boolean =>
	!/\bdescribe\.(skip|todo)|\.only\b/.test(text ?? '') && (text ?? '').split('\n').some((line) => /^\s*(it|test)(\.each\(.*\))?\(/.test(line) && line.includes(test));

const Closed = z.union([z.strictObject({ at: z.iso.datetime(), fixed_by: z.string().min(1) }), z.strictObject({ at: z.iso.datetime(), accepted: z.string().min(1) })]);

export function escapeProblems(escapes: Record<string, unknown>, paths: readonly string[]): string[] {
	const State = z.object({ on: z.enum(['none', ...paths]).optional(), closed: Closed.optional() });
	return Object.entries(escapes).flatMap(([file, escape]) => {
		const parsed = State.safeParse(escape);
		return parsed.success ? [] : [`${file}: ${z.prettifyError(parsed.error)}`];
	});
}

const listed = (values: string[]) => values.join(', ') || 'none';

export function unattendedProblems(paths: Unattended, workflows: Record<string, string>, read: (file: string) => string | undefined, matches: (glob: string) => boolean): string[] {
	const problems: string[] = [];
	for (const [file, text] of Object.entries(workflows)) {
		const reach = reachOf(text);
		if (acts(reach) && !Object.values(paths).some((entry) => entry.workflow === file))
			problems.push(`${file}: runs unattended (${listed(unattendedTriggers(reach))}) and can write (${listed(reach.writes)}) or use secrets (${listed(reach.secrets)}), but ${unattendedFile} does not list it. Judge its risk and add it.`);
	}
	for (const [name, entry] of Object.entries(paths)) {
		const at = `${unattendedFile}: ${name}`;
		const text = workflows[entry.workflow];
		if (text === undefined) {
			problems.push(`${at}: ${entry.workflow} does not exist. Fix the path or remove the entry.`);
			continue;
		}
		const reach = reachOf(text);
		for (const key of ['triggers', 'writes', 'secrets'] as const) {
			if (sorted(entry[key]).join() !== reach[key].join())
				problems.push(`${at}: ${key} are now ${listed(reach[key])}, not ${listed(entry[key])}. What it can reach changed, so judge its risk again: update ${key}, risk, why and reviewed.`);
		}
		for (const glob of entry.files.filter((g) => !matches(g))) problems.push(`${at}: files "${glob}" matches nothing.`);
		if (reach.writes.length === 0) continue;
		if (!runsGate(text, name)) problems.push(`${at}: ${entry.workflow} has no step that runs "node scripts/ledger.ts gate ${name}", so a known defect would not stop it.`);
		if (!entry.proofs) problems.push(`${at}: it writes unattended, so it needs proofs: closure (the app loads whatever it writes or keeps) and satisfiable (whatever it is asked for has a valid answer).`);
		for (const [property, proof] of Object.entries(entry.proofs ?? {})) {
			if (!/\.(spec|e2e)\.ts$/.test(proof.file) || /\.local\.spec\.ts$/.test(proof.file)) problems.push(`${at}: ${property} proof ${proof.file} is not a committed test file.`);
			else if (!provenBy(read(proof.file), proof.test)) problems.push(`${at}: ${property} proof "${proof.test}" is not a running test in ${proof.file}.`);
		}
	}
	return problems;
}

export const pathsTouching = (paths: Unattended, changed: readonly string[]): string[] =>
	Object.entries(paths).flatMap(([name, entry]) => (changed.some((file) => entry.files.some((glob) => path.posix.matchesGlob(file, glob))) ? [name] : []));

if (import.meta.main) {
	const paths = readUnattended();
	const workflows = Object.fromEntries(globSync(`${workflowsDir}/*.{yml,yaml}`).map((file) => [file, readFileSync(file, 'utf8')]));
	const escapes = Object.fromEntries(globSync(`${escapesDir}/*.json`).map((file) => [file, JSON.parse(readFileSync(file, 'utf8')) as unknown]));
	report(
		[...escapeProblems(escapes, Object.keys(paths)), ...unattendedProblems(paths, workflows, (file) => (existsSync(file) ? readFileSync(file, 'utf8') : undefined), (glob) => globSync(glob).length > 0)],
		`unattended: ${Object.keys(paths).length} listed, reach and proofs current`
	);
}
