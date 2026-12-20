import { weekdayShort } from '#lib/domain/calendar.ts';
import type { Signal } from '#lib/domain/coach-decide.ts';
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
			case 'awayUnplanned': {
				const home = s.dates.filter((_, i) => s.places?.[i] === 'home');
				const away = s.dates.filter((_, i) => s.places?.[i] !== 'home');
				return [
					...(away.length > 0 ? [{ mark: 'away' as const, label: 'Away', days: days(away) }] : []),
					...(home.length > 0 ? [{ mark: 'away' as const, label: 'Home again', days: days(home) }] : [])
				];
			}
			case 'missedMainLift':
				return s.days.map((d) => ({ ...(d.reason ? { mark: 'off', reason: d.reason, label: timeOffLabels[d.reason] } : { mark: 'open', label: 'Not logged' }), days: weekdayShort(d.date), detail: capitalized(d.lifts.map((l) => movementLabels[l][0]).join(', ')) }));
			case 'nextWeekUnwritten':
				return [];
		}
	});
}
