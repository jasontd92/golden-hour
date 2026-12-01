import { addDays, monthDay } from './calendar.ts';
import { chartScale, type Observation } from './evolution-chart.ts';

export const chartRanges = ['30 days', '90 days', '1 year', 'All'] as const;
export type ChartRange = (typeof chartRanges)[number];

const daysBack: Record<Exclude<ChartRange, 'All'>, number> = { '30 days': 30, '90 days': 90, '1 year': 365 };

export interface RangePoint {
	date: string;
	share: number;
	value: number;
}

export interface RangeChart {
	points: RangePoint[];
	carried: RangePoint | undefined;
	ticks: number[];
	domain: [low: number, high: number];
	upIsBetter: boolean;
	dates: { share: number; label: string }[];
}

const dayNumber = (date: string) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / 86_400_000;

function dateLabel(date: string, days: number): string {
	const day = monthDay(date);
	if (days <= 366) return day;
	return days > 3 * 366 ? date.slice(0, 4) : `${day.split(' ')[0]} ${date.slice(0, 4)}`;
}

export function rangeChart(
	better: 'lower' | 'higher',
	observations: readonly Observation[],
	today: string,
	range: ChartRange
): RangeChart | undefined {
	const dated = observations.filter((o) => o.date <= today).toSorted((a, b) => a.date.localeCompare(b.date));
	const first = dated[0];
	if (!first) return undefined;
	const from = range === 'All' ? first.date.slice(0, 10) : addDays(today, -daysBack[range]);
	const days = Math.max(dayNumber(today) - dayNumber(from), 1);
	const share = (date: string) => (dayNumber(date) - dayNumber(from)) / days;
	const points = dated.filter((o) => o.date >= from).map((o) => ({ ...o, share: share(o.date) }));
	const before = dated.findLast((o) => o.date < from);
	const carried = before && { ...before, share: 0 };
	const values = [...points, ...(carried ? [carried] : [])].map((p) => p.value);
	return {
		points,
		carried,
		...chartScale(values),
		upIsBetter: better === 'higher',
		dates: [0, 0.5, 1].map((at) => {
			const date = addDays(from, Math.round(days * at));
			return { share: at, label: at === 1 ? 'Today' : dateLabel(date, days) };
		})
	};
}
