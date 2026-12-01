export const testBattery: readonly string[] = [
	'crossfit-total',
	'strict-pullups-max',
	'max-l-sit',
	'run-400m',
	'run-10k',
	'assault-bike-2mi',
	'row-5k',
	'grace',
	'fran',
	'diane',
	'fight-gone-bad',
	'most-improved-wod-3-cardio'
];

export const testsOutsideCatalog = ['max-ring-dips', 'max-hspu', 'mile-time-trial'] as const;
export type TestOutsideCatalog = (typeof testsOutsideCatalog)[number];

const rank = new Map<string, number>(testBattery.map((id, index) => [id, index]));

export function batteryRank(id: string): number | undefined {
	return rank.get(id);
}
