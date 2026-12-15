import type { AwayRecord } from './away.ts';
import { locations, type Location, type PlanSession } from './plan.ts';

// why: the screens' view of a stay, apart from its schema, so the first screen loads no validation for it (scripts/budgets.ts); names alone, since what each place has loads with the Where sheet
const placeNames: Record<Location, string> = { home: 'Home', rec: 'Rec center', globo: 'Globo gym', hotel: 'Hotel gym', outdoor: 'Running paths' };
export const placeName = (place: Location) => placeNames[place];
export const places = locations;

export function awayOn(records: readonly AwayRecord[], date: string): AwayRecord | undefined {
	return records
		.filter((r) => !r.deletedAt && r.from <= date && r.to >= date)
		.toSorted((a, b) => Date.parse(a.loggedAt) - Date.parse(b.loggedAt))
		.at(-1);
}

export interface Whereabouts {
	place: Location;
	// why: set by the athlete in the app, as against only planned there by the coach
	set: boolean;
	// why: the plan still has the session somewhere else, so the coach has not rewritten it yet (DESIGN.md §2)
	pending: boolean;
}

export function whereabouts(records: readonly AwayRecord[], date: string, session: Pick<PlanSession, 'location'> | undefined): Whereabouts | undefined {
	const record = awayOn(records, date);
	if (record) return { place: record.place, set: true, pending: session !== undefined && session.location !== record.place };
	if (session && session.location !== 'home') return { place: session.location, set: false, pending: false };
	return undefined;
}

