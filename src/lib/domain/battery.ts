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

// why: the catalog's names carry gym notes ("2 mile assault bike (home)") and it lacks three of the tests
const testNames: Readonly<Record<string, string>> = {
	'crossfit-total': 'CrossFit Total',
	'strict-pullups-max': 'Pull-up max',
	'max-l-sit': 'L-sit max',
	'max-ring-dips': 'Ring dip max',
	'max-hspu': 'Handstand push-up max',
	'run-400m': '400 m run',
	'mile-time-trial': 'Mile run',
	'run-10k': '10k run',
	'assault-bike-2mi': '2 mi bike',
	'row-5k': '5k row',
	grace: 'Grace',
	fran: 'Fran',
	diane: 'Diane',
	'fight-gone-bad': 'Fight Gone Bad',
	'most-improved-wod-3-cardio': 'Most Improved WOD #3'
};
export const testName = (id: string) => testNames[id] ?? id;
