import { testName } from '#lib/domain/battery.ts';
import type { OutlineMove, ShownOutline } from '#lib/domain/coach-outline.ts';
import { monthDay, weekdayShort } from '#lib/domain/calendar.ts';
export { signalLines, type SignalLine } from './signal-lines.ts';
import { doseDelta, type CoachUpdate, type DayChange } from '#lib/domain/coach-updates.ts';

export const shortDate = (date: string) => `${weekdayShort(date)} ${monthDay(date)}`;

// why: an open failure is retried by the next night's tick only if its reason still stands; once that night has passed the feed cannot promise a retry, so it says only that the change was not made
export function failureStatus(update: CoachUpdate, today: string): string {
	if (update.retry === 'stopped') return 'Stopped after two tries';
	return today <= update.today ? 'Tries again tomorrow' : 'Not applied';
}

export const moveText = ({ from, to }: Pick<OutlineMove, 'from' | 'to'>) => (to === null ? 'dropped' : `${to === from ? 'back ' : ''}to week ${to}`);

export function outlineStatus({ over }: ShownOutline): string | undefined {
	if (!over) return undefined;
	return over.kind === 'ended' ? `Ended ${shortDate(over.on)}` : 'Replaced';
}

export function caption(update: CoachUpdate, today: string): string {
	if (update.outcome === 'failed') return failureStatus(update, today);
	if (update.outline) return outlineStatus(update.outline) ?? update.outline.tests.map((t) => `${testName(t.id)} ${moveText(t)}`).join(' · ');
	const left = update.testsLeftOut?.length ?? 0;
	return [...(update.dose ? doseDelta(update.dose.before, update.dose.after) : []), ...(left > 0 ? [`${left} ${left === 1 ? 'test' : 'tests'} left out`] : [])].join(' · ');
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
