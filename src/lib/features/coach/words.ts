import { monthDay, weekdayShort } from '#lib/domain/calendar.ts';
export { signalLines, type SignalLine } from './signal-lines.ts';
import { doseDelta, type CoachUpdate, type DayChange } from '#lib/domain/coach-updates.ts';

export const shortDate = (date: string) => `${weekdayShort(date)} ${monthDay(date)}`;

// why: an open failure is retried by the next morning's tick only if its reason still stands; once that morning has passed the feed cannot promise a retry, so it says only that the change was not made
export function failureStatus(update: CoachUpdate, today: string): string {
	if (update.retry === 'stopped') return 'Stopped after two tries';
	return today <= update.today ? 'Tries again tomorrow' : 'Not applied';
}

export function caption(update: CoachUpdate, today: string): string {
	if (update.outcome === 'failed') return failureStatus(update, today);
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
