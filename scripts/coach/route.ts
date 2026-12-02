import type { Coach, Prescription } from '#lib/domain/plan.ts';
import type { CoachSettings, Watch } from './settings.ts';
import type { Unsigned } from './signatures.ts';
import type { Unit } from './units.ts';

export type Change = 'new' | 'work' | 'words';

const guarded = /\b(?:pain|hurts?|stop|skip|skipped|drop|dropped|rest|ill|sick|fever|symptoms?|unwell|no|not|never|only|unless|if|until|hard|easy|max|test)\b/gi;
const tally = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).map((m) => m.toLowerCase()).toSorted().join(' ');
const facts = (text: string) =>
	[
		text.split('\n').filter((l) => /^(?:## |WORK )/.test(l)).join('\n'),
		tally(text, /\d+(?:[.:]\d+)*/g),
		tally(text, guarded)
	].join('\n');

export function changeOf(before: string | undefined, after: string): Change {
	if (before === undefined) return 'new';
	return facts(before) === facts(after) ? 'words' : 'work';
}

const movementsOf = (p: Prescription): string[] => {
	if ('movements' in p) return p.movements.map((m) => m.movement);
	if ('movement' in p) return [p.movement];
	return 'lift' in p ? [p.lift] : [];
};

const within = <T>(allowed: readonly T[] | undefined, value: T | undefined) => allowed === undefined || (value !== undefined && allowed.includes(value));

export function watches(watch: Watch, unit: Unit): boolean {
	if (!unit.block || !unit.id.startsWith('block:') || unit.owners.includes(watch.coach)) return false;
	const moves = unit.block.prescriptions.flatMap(movementsOf);
	return (
		within(watch.days, unit.day) &&
		within(watch.weeks, unit.week) &&
		within(watch.kinds, unit.block.kind) &&
		(watch.movements === undefined || watch.movements.some((m) => moves.includes(m)) || (watch.movements.includes('run') && unit.block.kind === 'conditioning'))
	);
}

export interface Asked {
	unit: Unit;
	change: Change;
	before: string | undefined;
	coaches: Partial<Record<Coach, string>>;
}

export const watchersOf = (unit: Unit, settings: CoachSettings): Watch[] => settings.watches.filter((w) => watches(w, unit));

export function route(unsigned: readonly Unsigned[], settings: CoachSettings): Asked[] {
	const byUnit = new Map<string, Asked>();
	const carried = new Set<string>();
	for (const { unit, coach, before, deferred } of unsigned) {
		const change = changeOf(before, unit.text);
		if (deferred && before === undefined) carried.add(unit.id);
		const asked = byUnit.get(unit.id) ?? { unit, change, before, coaches: {} };
		if (asked.change === 'words') Object.assign(asked, { change, before });
		asked.coaches[coach] = 'yours';
		byUnit.set(unit.id, asked);
	}
	for (const asked of byUnit.values()) {
		if (asked.change === 'words' || (asked.change === 'new' && carried.has(asked.unit.id))) continue;
		for (const watch of watchersOf(asked.unit, settings)) {
			asked.coaches[watch.coach] = [asked.coaches[watch.coach], watch.interest].filter(Boolean).join('; ');
		}
	}
	return [...byUnit.values()];
}
