import { monthDay, weekdayName, weekdayShort } from './calendar.ts';
import { coachNames, type PlanSession } from './plan.ts';
import type { SearchEntry } from './search.ts';

function strings(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	return typeof value === 'object' && value !== null ? Object.values(value).flatMap(strings) : [];
}

export function planEntries(plan: readonly PlanSession[]): SearchEntry[] {
	return plan.map((session) => ({
		key: session.date,
		title: session.title,
		note: `${weekdayShort(session.date)} ${monthDay(session.date)}`,
		words: [
			`week ${session.week}`,
			weekdayName(session.date),
			session.label ?? '',
			...session.signedBy.map((coach) => coachNames[coach]),
			...session.blocks.flatMap((b) => [b.name, ...strings(b.prescriptions)])
		].join(' ')
	}));
}
