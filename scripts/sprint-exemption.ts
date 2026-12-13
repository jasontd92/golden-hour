import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// why: the CEO lifted the oracle-only rule for tests for one sprint; deleting this file (or passing `until`) restores it in the guard hook and in CI alike
export const exemptionFile = '.sprint/ds/exemption.json';

export interface Exemption {
	trailer: string;
	until: string;
	reason: string;
}

export const hasTrailerLine = (message: string, trailer: string) => message.split('\n').some((line) => line.trim() === trailer);

// why: a malformed or expired file counts as no exemption, so a mistake fails closed; `until` is the last day (UTC) the exemption holds
export function activeExemption(text: string | undefined, now: Date): Exemption | undefined {
	if (text === undefined) return undefined;
	let parsed: Partial<Exemption>;
	try {
		parsed = JSON.parse(text) as Partial<Exemption>;
	} catch {
		return undefined;
	}
	const { trailer, until, reason } = parsed;
	if (typeof trailer !== 'string' || !/^Design-sprint: \S+$/.test(trailer)) return undefined;
	if (typeof until !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(until))) return undefined;
	if (typeof reason !== 'string' || reason.trim() === '') return undefined;
	return now.toISOString().slice(0, 10) <= until ? { trailer, until, reason } : undefined;
}

export function exemptionInWorkingTree(root: string): string | undefined {
	try {
		return readFileSync(path.join(root, exemptionFile), 'utf8');
	} catch {
		return undefined;
	}
}

export function exemptionInCommit(sha: string, cwd?: string): string | undefined {
	try {
		return execFileSync('git', ['show', `${sha}:${exemptionFile}`], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
	} catch {
		return undefined;
	}
}
