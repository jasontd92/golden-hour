import { monthDay, weekdayShort } from '#lib/domain/calendar.ts';
export { signalLines, type SignalLine } from './signal-lines.ts';
import { doseDelta, type CoachUpdate, type DayChange } from '#lib/domain/coach-updates.ts';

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
