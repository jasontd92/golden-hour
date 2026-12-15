import type { Page } from '@playwright/test';
import { disclosure, expect, test } from './test.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
import { serverRows } from './server-db.ts';
import { e2eSyncToken } from './sync-env.ts';
import type { PlanSession, Prescription } from '../src/lib/domain/plan.ts';

// why: the timer's round times and Fight Gone Bad's reps per station are saved with the session. Each date is found in the served plan, so a head-coach rewrite re-points the spec instead of silently testing another workout
const amrap20 = servedSession('an AMRAP 20 of bike, power cleans and pull-ups', (s) =>
	s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'amrap' && p.minutes === 20 && p.movements.length === 3 && p.movements[1]?.movement === 'power_clean'))
);
const threeRounds = servedSession('3 rounds for time with no cap of run, 6 pull-ups, 10 push press', (s) =>
	s.blocks.some((b) =>
		b.prescriptions.some(
			(p) =>
				p.kind === 'forTime' &&
				p.rounds === 3 &&
				p.timeCapMinutes === undefined &&
				p.movements[0]?.movement === 'run' &&
				p.movements.some((m) => m.movement === 'push_press' && 'reps' in m && m.reps === 10)
		)
	)
);
const fightGoneBad = servedSession('Fight Gone Bad as 3 rounds of five 1 min stations', (s) =>
	s.tests?.includes('fight-gone-bad') === true &&
	s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'intervals' && p.rounds === 3 && p.movements.length === 5 && p.movements.every((m) => 'seconds' in m && m.seconds === 60)))
);

function where(session: PlanSession, match: (p: Prescription) => boolean): { blockIndex: number; prescriptionIndex: number } {
	for (const [blockIndex, block] of session.blocks.entries()) {
		const prescriptionIndex = block.prescriptions.findIndex(match);
		if (prescriptionIndex >= 0) return { blockIndex, prescriptionIndex };
	}
	throw new Error(`no matching prescription on ${session.date}`);
}
const amrapAt = where(amrap20, (p) => p.kind === 'amrap' && p.minutes === 20);
const threeRoundsAt = where(threeRounds, (p) => p.kind === 'forTime' && p.rounds === 3);
const fightGoneBadAt = where(fightGoneBad, (p) => p.kind === 'intervals');
const stations = ['Thruster', 'SDHP', 'Box jump', 'Push press', 'Burpee'];

interface StoredSession {
	id: string;
	pending: 0 | 1;
	record: { kind?: 'session'; sessionDate?: string; rpe?: number; roundTimes?: unknown; stationReps?: unknown };
}

const sessionRecords = async (page: Page) =>
	(
		await page.evaluate(
			() =>
				new Promise<StoredSession[]>((resolve, reject) => {
					const open = indexedDB.open('golden-hour-log');
					open.onerror = () => reject(open.error);
					open.onsuccess = () => {
						const all = open.result.transaction('records').objectStore('records').getAll();
						all.onerror = () => reject(all.error);
						all.onsuccess = () => {
							open.result.close();
							resolve(all.result as StoredSession[]);
						};
					};
				})
		)
	).filter((r) => r.record.kind === 'session');

const stepTitle = (page: Page) => page.locator('header .title');
const timerBox = (page: Page) => page.getByRole('region', { name: 'Timer' });
const roundDone = (page: Page) => timerBox(page).getByRole('button', { name: 'Round done', exact: true });
const stop = (page: Page) => timerBox(page).getByRole('button', { name: 'Stop', exact: true });
const undoRound = (page: Page) => timerBox(page).getByRole('button', { name: 'Undo round', exact: true });
const roundsScore = (page: Page) => page.getByRole('textbox', { name: 'Rounds + reps' });
const timeScore = (page: Page) => page.getByRole('textbox', { name: 'Time' });
const grid = (page: Page) => page.getByRole('group', { name: 'Reps per station' });
const cell = (page: Page, station: string, round: number) => grid(page).getByRole('textbox', { name: `${station}, round ${round}, reps`, exact: true });
const restCell = (page: Page, station: string, round: number) => timerBox(page).getByRole('textbox', { name: `${station}, round ${round}, reps`, exact: true });
const saveButton = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const effort = (page: Page, value: number) => page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: new RegExp(`^${value}(, planned)?$`) });
const saved = (page: Page) => page.getByTestId('saved');
const seconds = (n: number) => n * 1000;
const lead = 10;

// why: as in metcon-timer.e2e.ts, pausing the clock makes Start timer begin at an exact time; withToken saves the sync token first so the save is pushed to the e2e server
async function sessionStep(page: Page, date: string, { withToken = false } = {}): Promise<void> {
	await page.clock.install({ time: new Date(`${date}T09:00:00`) });
	if (withToken) {
		await page.goto('/sync');
		await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
		await page.getByRole('button', { name: 'Save' }).click();
		await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();
	}
	await page.goto(`/log/${date}`);
	await expect(page.locator('footer button').first()).toBeVisible();
	if ((await stepTitle(page).textContent()) !== 'Session') await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await expect(stepTitle(page)).toHaveText('Session');
	await page.clock.pauseAt(new Date(`${date}T09:30:00`));
}

async function startTimer(page: Page): Promise<void> {
	await timerBox(page).getByRole('button', { name: 'Start timer' }).click();
	await page.clock.runFor(500);
}
const afterStart = (n: number) => seconds(lead + n) - 500;

async function tap(page: Page, button: ReturnType<typeof roundDone>): Promise<void> {
	await button.click();
	await page.clock.runFor(500);
}

// why: the score fields sit behind the open timer; Enter score (Skip timer on a day with no score, as Fight Gone Bad) closes it when it is there
async function scoreFields(page: Page): Promise<void> {
	const leave = page.getByRole('button', { name: /^(Enter score|Skip timer)$/ });
	if ((await leave.count()) > 0) await leave.click();
	await expect(timerBox(page)).toHaveCount(0);
}

async function save(page: Page, rpe: number): Promise<void> {
	await effort(page, rpe).click();
	await saveButton(page).click();
	await expect(saved(page)).toContainText('Session saved');
}

async function synced(page: Page, id: string): Promise<Record<string, unknown>> {
	await page.clock.resume();
	await expect.poll(async () => (await sessionRecords(page)).map((r) => r.pending)).toEqual([0]);
	const [row] = await serverRows('session_logs', [id]);
	expect(row).toMatchObject({ id });
	return row as Record<string, unknown>;
}

test.describe('claim 1: the rounds tapped on the timer save with the session as roundTimes, and show as "Rounds m:ss · m:ss"', () => {
	test(`AMRAP 20 (${amrap20.date}): two rounds at 4:10 and 4:20 save as roundTimes { blockIndex, prescriptionIndex, seconds: [250, 260] }, read "Rounds 4:10 · 4:20" on the saved screen and after a reload, and reach session_logs.round_times as JSON (rules out times measured from Start rather than the get-ready, cumulative times, rounds kept only in the timer run, or a column the sync leaves out)`, async ({ page }, testInfo) => {
		await sessionStep(page, amrap20.date, { withToken: true });
		await startTimer(page);
		await page.clock.runFor(afterStart(4 * 60 + 10));
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(4 * 60 + 20) - 500);
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(20 * 60));
		await expect(roundsScore(page)).toHaveValue('2');
		await save(page, 8);
		await expect(page.getByTestId('round-times-summary')).toHaveText('Rounds 4:10 · 4:20');
		await expect(saved(page)).toContainText('Rounds 4:10 · 4:20');
		await captureEvidence(page, testInfo, 'metcon-log-round-times-saved');

		const [stored, ...others] = await sessionRecords(page);
		expect(others).toEqual([]);
		expect(stored?.record.roundTimes).toStrictEqual({ ...amrapAt, seconds: [250, 260] });

		const row = await synced(page, stored!.id);
		expect(JSON.parse(String(row.round_times))).toStrictEqual({ ...amrapAt, seconds: [250, 260] });
		expect(row.station_reps).toBeNull();

		await page.reload();
		await expect(saved(page)).toContainText('Rounds 4:10 · 4:20');
	});

	test(`3 rounds for time (${threeRounds.date}): rounds of 2:30 and 2:40 and a Stop at 2:20 save all three, [150, 160, 140], and read "Rounds 2:30 · 2:40 · 2:20" (rules out dropping the round ended by Stop, or saving only the last round)`, async ({ page }) => {
		await sessionStep(page, threeRounds.date);
		await startTimer(page);
		await page.clock.runFor(afterStart(150));
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(160) - 500);
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(140) - 500);
		await tap(page, stop(page));
		await expect(timeScore(page)).toHaveValue('7:30');
		await scoreFields(page);
		await save(page, 8);
		await expect(saved(page)).toContainText('Rounds 2:30 · 2:40 · 2:20');
		const [stored] = await sessionRecords(page);
		expect(stored?.record.roundTimes).toStrictEqual({ ...threeRoundsAt, seconds: [150, 160, 140] });
	});

	test(`AMRAP 20 (${amrap20.date}): a round undone and tapped again saves the corrected rounds only, [100, 130] (rules out saving every tap, including the undone one)`, async ({ page }) => {
		await sessionStep(page, amrap20.date);
		await startTimer(page);
		await page.clock.runFor(afterStart(100));
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(50) - 500);
		await tap(page, roundDone(page));
		await undoRound(page).click();
		await page.clock.runFor(seconds(80) - 500);
		await tap(page, roundDone(page));
		await expect(timerBox(page)).toContainText('2 rounds');
		await scoreFields(page);
		await expect(roundsScore(page)).toHaveValue('2');
		await save(page, 8);
		await expect(saved(page)).toContainText('Rounds 1:40 · 2:10');
		const [stored] = await sessionRecords(page);
		expect(stored?.record.roundTimes).toStrictEqual({ ...amrapAt, seconds: [100, 130] });
	});

	test(`AMRAP 20 (${amrap20.date}): no rounds tapped and a typed 5+12 saves with no roundTimes key and no Rounds line (rules out an empty list, or a Rounds line with nothing in it)`, async ({ page }) => {
		await sessionStep(page, amrap20.date);
		await startTimer(page);
		await page.clock.runFor(afterStart(60));
		await scoreFields(page);
		await roundsScore(page).fill('5+12');
		await save(page, 8);
		await expect(saved(page)).not.toContainText('Rounds');
		await expect(page.getByTestId('round-times-summary')).toHaveCount(0);
		const [stored] = await sessionRecords(page);
		expect(stored?.record).not.toHaveProperty('roundTimes');
	});
});

test.describe('claim 2: Fight Gone Bad takes reps per station, in each rest and as a grid on the Session step', () => {
	test(`Fight Gone Bad (${fightGoneBad.date}): each rest shows that round's five station fields in the Timer region, the values typed there are the grid's values, the grid totals them as "Total 188 reps", and the save stores reps[round][station] with null for a blank, shows "Total 188 reps", syncs to session_logs.station_reps, and Today's Fight Gone Bad line reads "✓ 188 reps" (rules out fields shown during work, a row for the wrong round, rest values kept apart from the grid, blanks dropped so stations shift, a total of filled fields, or a column the sync leaves out)`, async ({ page }, testInfo) => {
		await sessionStep(page, fightGoneBad.date, { withToken: true });
		await startTimer(page);
		await page.clock.runFor(afterStart(30));
		await expect(timerBox(page).getByRole('textbox')).toHaveCount(0);

		await page.clock.runFor(seconds(5 * 60 - 30 + 1));
		await expect(timerBox(page)).toContainText(/rest/i);
		await expect(timerBox(page).getByRole('textbox')).toHaveCount(5);
		for (const [i, station] of stations.entries()) await expect(timerBox(page).getByRole('textbox').nth(i)).toHaveAccessibleName(`${station}, round 1, reps`);
		for (const [station, reps] of [['Thruster', '20'], ['SDHP', '18'], ['Push press', '15'], ['Burpee', '12']] as const) await restCell(page, station, 1).fill(reps);
		await captureEvidence(page, testInfo, 'metcon-log-fgb-rest-row');

		await page.clock.runFor(seconds(60));
		await expect(timerBox(page)).toContainText('2/3');
		await expect(timerBox(page).getByRole('textbox')).toHaveCount(0);

		await page.clock.runFor(seconds(5 * 60));
		await expect(timerBox(page).getByRole('textbox')).toHaveCount(5);
		await expect(restCell(page, 'Thruster', 2)).toBeVisible();
		await expect(restCell(page, 'Thruster', 1)).toHaveCount(0);
		for (const [station, reps] of [['Thruster', '18'], ['SDHP', '16'], ['Box jump', '14'], ['Push press', '13'], ['Burpee', '11']] as const) await restCell(page, station, 2).fill(reps);

		await page.clock.runFor(seconds(7 * 60));
		await scoreFields(page);
		await expect(grid(page).getByRole('textbox')).toHaveCount(15);
		await expect(cell(page, 'Thruster', 1)).toHaveValue('20');
		await expect(cell(page, 'Box jump', 1)).toHaveValue('');
		await expect(cell(page, 'Burpee', 1)).toHaveValue('12');
		await expect(cell(page, 'Box jump', 2)).toHaveValue('14');
		await expect(cell(page, 'Burpee', 2)).toHaveValue('11');
		await expect(grid(page)).toContainText('Total 137 reps');

		for (const [station, reps] of [['Thruster', '17'], ['Box jump', '12'], ['Push press', '12'], ['Burpee', '10']] as const) await cell(page, station, 3).fill(reps);
		await expect(grid(page)).toContainText('Total 188 reps');
		await captureEvidence(page, testInfo, 'metcon-log-fgb-grid');

		await save(page, 9);
		await expect(saved(page)).toContainText('Total 188 reps');
		const reps = [
			[20, 18, null, 15, 12],
			[18, 16, 14, 13, 11],
			[17, null, 12, 12, 10]
		];
		const [stored] = await sessionRecords(page);
		expect(stored?.record.stationReps).toStrictEqual({ ...fightGoneBadAt, reps });

		const row = await synced(page, stored!.id);
		expect(JSON.parse(String(row.station_reps))).toStrictEqual({ ...fightGoneBadAt, reps });
		expect(row.round_times).toBeNull();

		// why: Today's block disclosure holds its lines, and a done block may start closed
		await page.goto('/');
		const block = disclosure(page.locator('main'), 'Fight Gone Bad');
		const details = block.locator('xpath=..');
		if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) await block.click();
		await expect(details.getByText('✓ 188 reps')).toBeVisible();
	});

	test(`Fight Gone Bad (${fightGoneBad.date}): a station typed "1o" holds Save with "Fix the reps"; cleared, one count among blanks saves with nulls everywhere else (rules out saving a non-number, or requiring every station)`, async ({ page }) => {
		await sessionStep(page, fightGoneBad.date);
		await scoreFields(page);
		await effort(page, 9).click();
		await cell(page, 'SDHP', 2).fill('1o');
		await expect(saveButton(page)).toBeDisabled();
		await expect(page.locator('#save-why')).toHaveText('Fix the reps');

		await cell(page, 'SDHP', 2).fill('');
		await cell(page, 'Burpee', 3).fill('9');
		await expect(grid(page)).toContainText('Total 9 reps');
		await expect(saveButton(page)).toBeEnabled();
		await saveButton(page).click();
		await expect(saved(page)).toContainText('Total 9 reps');
		const [stored] = await sessionRecords(page);
		expect(stored?.record.stationReps).toStrictEqual({
			...fightGoneBadAt,
			reps: [
				[null, null, null, null, null],
				[null, null, null, null, null],
				[null, null, null, null, 9]
			]
		});
	});

	test(`Fight Gone Bad (${fightGoneBad.date}): an all-blank grid saves with no stationReps key and no Total line (rules out an all-null grid stored, or "Total 0 reps")`, async ({ page }) => {
		await sessionStep(page, fightGoneBad.date);
		await scoreFields(page);
		await expect(grid(page).getByRole('textbox')).toHaveCount(15);
		await save(page, 9);
		await expect(saved(page)).not.toContainText('Total');
		const [stored] = await sessionRecords(page);
		expect(stored?.record).not.toHaveProperty('stationReps');
	});

	test(`AMRAP 20 (${amrap20.date}): a workout that is not all timed stations shows no Reps per station grid (rules out the grid on every timed workout)`, async ({ page }) => {
		await sessionStep(page, amrap20.date);
		await scoreFields(page);
		await expect(roundsScore(page)).toBeVisible();
		await expect(grid(page)).toHaveCount(0);
	});
});
