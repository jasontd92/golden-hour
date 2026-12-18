import { monthDay, weekdayShort } from '#lib/domain/calendar.ts';
import type { Signal } from '#lib/domain/coach-decide.ts';
import { doseDelta, type CoachUpdate, type DayChange } from '#lib/domain/coach-updates.ts';
import { timeOffLabels, type TimeOffReason } from '#lib/domain/time-off.ts';
import { movementLabels } from '#lib/ui/movement-labels.ts';

// why: a signal is drawn with the day mark the athlete already knows from the plan (DESIGN.md §1.4), and named in words only for assistive tech and the row's label
export interface SignalLine {
	mark: 'off' | 'away' | 'open';
	reason?: TimeOffReason;
	label: string;
	days: string;
	detail?: string;
}

const capitalized = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

const days = (dates: readonly string[]) => dates.map(weekdayShort).join(', ');

export function signalLines(signals: readonly Signal[]): SignalLine[] {
	return signals.flatMap((s): SignalLine[] => {
		switch (s.kind) {
			case 'timeOffAhead': {
				const reasons = [...new Set(s.days.map((d) => d.reason))];
				return reasons.map((reason) => ({ mark: 'off', reason, label: timeOffLabels[reason], days: days(s.days.filter((d) => d.reason === reason).map((d) => d.date)) }));
			}
			case 'awayUnplanned':
				return [{ mark: 'away', label: 'Away', days: days(s.dates) }];
			case 'missedMainLift':
				return s.days.map((d) => ({ mark: 'open', label: 'Not logged', days: weekdayShort(d.date), detail: capitalized(d.lifts.map((l) => movementLabels[l][0]).join(', ')) }));
			case 'nextWeekUnwritten':
				return [];
		}
	});
}

export const shortDate = (date: string) => `${weekdayShort(date)} ${monthDay(date)}`;

export function caption(update: CoachUpdate): string {
	if (update.outcome === 'failed') return update.retry === 'stopped' ? 'Stopped after two tries' : 'Tries again tomorrow';
	return update.dose ? doseDelta(update.dose.before, update.dose.after).join(' · ') : '';
}

export function changeCaption(change: DayChange): string {
	switch (change.kind) {
		case 'new':
			return 'New';
		case 'edited':
			return 'Edited';
		case 'moved':
			return change.was ? `Moved from ${weekdayShort(change.movedFrom)}, was ${change.was.title}` : `Moved from ${weekdayShort(change.movedFrom)}`;
		case 'replaced':
		case 'dropped':
			return `Was ${change.was.title}`;
	}
}
