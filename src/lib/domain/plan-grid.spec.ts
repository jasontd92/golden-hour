import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanWeek, type PlanSession } from './plan.ts';
import { attemptDates, columnNames, nextAttempt, planGrid, shortTitle, testIds, trainingMaxByWeek, weekSummary } from './plan-grid.ts';
import { planSessions } from './schedule.ts';
import { testBattery, testsOutsideCatalog } from './battery.ts';
import { WorkoutsFile } from './history.ts';

const plan: PlanSession[] = planSessions(
	readdirSync('plan')
		.filter((file) => /^week-\d+\.json$/.test(file))
		.map((file) => PlanWeek.parse(JSON.parse(readFileSync(`plan/${file}`, 'utf8'))))
);

const day = (date: string) => planGrid(plan).flatMap((w) => w.days).find((d) => d.date === date);
const labels = (week: number) =>
	planGrid(plan)
		.find((w) => w.week === week)
		?.days.map((d) => d.label ?? '');

describe('planGrid', () => {
	it('lays out 13 weeks of Mon–Sat grouped by phase, week 1 from the dropped Mon 11-30 (rules out rows that start on the first session)', () => {
		const grid = planGrid(plan);
		expect(grid.map((w) => w.week)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
		expect(grid.every((w) => w.days.length === 6)).toBe(true);
		expect(grid[0]?.days.map((d) => d.session?.id)).toEqual([undefined, 'evo5-w01-tue', 'evo5-w01-wed', 'evo5-w01-thu', 'evo5-w01-fri', 'evo5-w01-sat']);
		expect(grid.filter((w) => w.firstOfPhase).map((w) => `${w.week} ${w.phase}`)).toEqual(['1 Leader', '7 Max test', '8 Anchor', '11 Deload', '12 Retest']);
	});

	it('renders only the weeks that exist', () => {
		expect(planGrid(plan.filter((s) => s.week === 1)).map((w) => w.week)).toEqual([1]);
		expect(planGrid([])).toEqual([]);
	});

	it('shows every day signed HARD as hard, weeks 1 and 2 included (rules out softening the introductory weeks)', () => {
		const signedHard = (week: number) =>
			[...readFileSync(`team/evo5/weeks/week-${String(week).padStart(2, '0')}.md`, 'utf8').matchAll(/^## (?:Mon|Tue|Wed|Thu|Fri|Sat) (\d\d-\d\d).*HARD/gm)].map((m) => m[1]);
		expect([1, 2].map(signedHard)).toEqual([
			['12-02', '12-04'],
			['12-07', '12-09', '12-11']
		]);
		for (const { week, days } of planGrid(plan)) {
			expect(days.filter((d) => d.hard).map((d) => d.date.slice(5)), `week ${week}`).toEqual(signedHard(week));
		}
	});

	it('gives no day a scaled mark (rules out a flag kept for the grid to read)', () => {
		for (const d of planGrid(plan).flatMap((w) => w.days)) expect(d, d.date).not.toHaveProperty('scaled');
	});

	it('marks hard days, tests, holidays and rest', () => {
		expect(day('2026-12-02')).toMatchObject({ hard: true, test: undefined });
		expect(day('2026-12-03')).toMatchObject({ hard: false });
		expect(day('2026-12-14')).toMatchObject({ hard: true });
		expect(day('2026-12-23')).toMatchObject({ hard: true, test: 'Mile' });
		expect(day('2027-02-16')).toMatchObject({ session: undefined, hard: false, label: undefined });
	});

	it('keeps the holiday lifts, which are easy, and still names the holiday (rules out treating a holiday as rest)', () => {
		expect(day('2026-12-25')).toMatchObject({ session: { id: 'evo5-w04-fri' }, hard: false, holiday: 'Christmas', label: 'Christmas' });
		expect(day('2027-01-01')).toMatchObject({ session: { id: 'evo5-w05-fri' }, hard: false, holiday: "New Year's" });
	});
});

describe('cell labels', () => {
	it('name each test on its own day, and nothing on ordinary days (rules out a label from the title)', () => {
		expect(labels(2)).toEqual(['Fran', 'HSPU max', '', 'Dip + L-sit max', '', '']);
		expect(labels(3)).toEqual(['', '', '', '', '', '']);
		expect(labels(8)).toEqual(['', '', '400', '', 'Row 5k', '']);
		expect(labels(10)).toEqual(['WOD #3', '', '', '', '', '']);
	});

	it('mark the three week 7 max-rep sets without making them battery tests', () => {
		expect(labels(7)).toEqual(['Max-rep set', 'Max-rep set', '', '', 'Max-rep set', '']);
		expect(day('2027-01-11')?.test).toBeUndefined();
	});

	it('show every retest in weeks 11 to 13, and blanks on the rest and easy days', () => {
		expect(labels(11)).toEqual(['Fight Gone Bad', '', '', '', 'Fran', '']);
		expect(labels(12)).toEqual(['CrossFit Total', '', '', '', '', '10k']);
		expect(labels(13)).toEqual(['Bike 2 mi', 'Skill maxes', '', 'Mile', '', '400 + Grace']);
	});
});

describe('columnNames', () => {
	it('are fixed: Squat, Press, Hard run, Easy run, Deadlift, Long run', () => {
		expect(columnNames).toEqual(['Squat', 'Press', 'Hard run', 'Easy run', 'Deadlift', 'Long run']);
	});
});

describe('weekSummary', () => {
	it('gives the scheme, the training maxes, the long run and the planned count', () => {
		expect(weekSummary(plan, 2)).toEqual({
			week: 2,
			phase: 'Leader',
			monday: '2026-12-07',
			sunday: '2026-12-13',
			scheme: '65/75/85% × 5',
			trainingMaxes: [
				{ lift: 'back_squat', value: 215 },
				{ lift: 'shoulder_press', value: 135 },
				{ lift: 'deadlift', value: 280 }
			],
			longRunMinutes: 61,
			tests: 3,
			planned: 6
		});
		expect(weekSummary(plan, 10)?.scheme).toBe('75/85/95% × 5/3/1+');
		expect(weekSummary(plan, 14)).toBeUndefined();
	});

	it('leaves the dropped Monday lift out of week 1 (rules out a squat training max with no squat)', () => {
		expect(weekSummary(plan, 1)).toMatchObject({ monday: '2026-11-30', planned: 5, trainingMaxes: [{ lift: 'shoulder_press', value: 135 }, { lift: 'deadlift', value: 280 }] });
	});

	it('gives the retest weeks no long run: their Saturdays are a 10k and a 400 test (rules out any Saturday run)', () => {
		expect([12, 13].map((week) => weekSummary(plan, week)?.longRunMinutes)).toEqual([undefined, undefined]);
	});
});

describe('attempts', () => {
	it('finds when a benchmark or lift is next tested', () => {
		expect(attemptDates(plan, 'benchmark', 'fran').map((s) => s.week)).toEqual([2, 11]);
		expect(attemptDates(plan, 'benchmark', 'grace').map((s) => s.week)).toEqual([9, 13]);
		expect(nextAttempt(plan, 'benchmark', 'fran', '2026-12-07')).toBe(2);
		expect(nextAttempt(plan, 'benchmark', 'fran', '2026-12-08')).toBe(11);
		expect(attemptDates(plan, 'benchmark', 'max-l-sit').map((s) => s.week)).toEqual([2, 13]);
		expect(nextAttempt(plan, 'lift', 'back-squat', '2026-11-18')).toBe(12);
		expect(nextAttempt(plan, 'benchmark', 'turkey-trot-triple', '2026-11-18')).toBeUndefined();
	});

	it('steps the training max week by week, from the first squat in week 2', () => {
		const training = trainingMaxByWeek(plan, 'back_squat').filter((w) => w.week <= 11);
		expect(training.map((w) => w.week)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
		expect(training.map((w) => w.value)).toEqual([215, 215, 225, 225, 225, 225, 235, 235, 235, 235]);
	});

	it('has no training max in the CrossFit Total week (rules out reading the 1RM the attempts are loaded from as a training max)', () => {
		expect(trainingMaxByWeek(plan, 'back_squat').some((w) => w.week >= 12)).toBe(false);
		expect(weekSummary(plan, 12)).toMatchObject({ scheme: undefined, trainingMaxes: [] });
	});
});

describe('shortTitle', () => {
	const session = (title: string) => ({ ...(plan[0] as PlanSession), title });
	it('drops the column focus the header already names, and keeps any other title whole (rules out cutting a focus that is not the column\'s)', () => {
		expect(shortTitle(session('Deadlift + Metcon'), 'Deadlift')).toBe('Metcon');
		expect(shortTitle(session('Easy run + Skill practice'), 'Easy run')).toBe('Skill practice');
		expect(shortTitle(session('Press + Upper volume'), 'Easy run')).toBe('Press + Upper volume');
		expect(shortTitle(session('Long run'), 'Long run')).toBe('Long run');
		expect(shortTitle(session('4 x 4 min'), undefined)).toBe('4 x 4 min');
	});

	it('gives every planned day a short title, so no session cell is empty (rules out a bare outlined today)', () => {
		for (const d of planGrid(plan).flatMap((w) => w.days)) if (d.session) expect(d.short, d.date).toBeTruthy();
	});
});

describe("the plan's tests", () => {
	const catalog = new Set(WorkoutsFile.parse(JSON.parse(readFileSync('data/normalized/workouts.json', 'utf8'))).map((w) => w.id));

	it('are each either in the battery or on the typed list of tests outside the catalog', () => {
		expect([...new Set(plan.flatMap(testIds))].sort()).toEqual([...testBattery, ...testsOutsideCatalog].sort());
	});

	it('give a label to every session that has one, so the grid can show it', () => {
		for (const session of plan) if (testIds(session).length > 0) expect(session.label, session.id).toBeTruthy();
	});

	it('keep the battery to catalog workouts, and move a test into it once it becomes one', () => {
		expect(testBattery.filter((id) => !catalog.has(id))).toEqual([]);
		expect(testsOutsideCatalog.filter((id) => catalog.has(id))).toEqual([]);
	});
});
