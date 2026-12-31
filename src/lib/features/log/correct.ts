import type { LogRecord } from '#lib/domain/log.ts';
import { maxHoldSeconds, type PlanSession } from '#lib/domain/plan.ts';
import { loggedAt, logSteps, stepTitle } from './steps.ts';
import type { Amendment, LogStore } from './store.ts';

export type Correctable = 'reps' | 'seconds' | 'load';

export interface CorrectableSet {
	id: string;
	title: string;
	fields: { field: Correctable; value: number }[];
}

const by: Record<Correctable, number> = { reps: 1, seconds: 1, load: 5 };
const least: Record<Correctable, number> = { reps: 0, seconds: 0, load: 5 };
const most: Record<Correctable, number> = { reps: Infinity, seconds: maxHoldSeconds, load: Infinity };

export function correctableSets(session: PlanSession, blockIndex: number, sets: readonly LogRecord[]): CorrectableSet[] {
	const steps = logSteps(session);
	const logged = loggedAt(steps, sets);
	return steps.flatMap((step, i) => {
		const set = logged[i];
		if (!set || step.blockIndex !== blockIndex) return [];
		const asked: Correctable[] = step.enterLoad ? ['load'] : ['load', step.hold ? 'seconds' : 'reps'];
		const fields = asked.flatMap((field) => {
			const value = set[field];
			return value === undefined ? [] : [{ field, value }];
		});
		return fields.length === 0 ? [] : [{ id: set.id, title: step.backOff ? `Back-off · ${step.setIndex + 1} of ${step.setCount}` : stepTitle(step), fields }];
	});
}

// why: worked out from the stored set, not the one on screen, so quick taps all count
export const correctSet = (store: LogStore, id: string, field: Correctable, direction: 1 | -1): Promise<void> =>
	store.amend(id, (set): Amendment => {
		const from = set[field];
		return from === undefined ? {} : { [field]: Math.min(most[field], Math.max(least[field], from + direction * by[field])) };
	});
