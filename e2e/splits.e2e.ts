import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
import { serverRows } from './server-db.ts';
import { e2eSyncToken } from './sync-env.ts';

// why: the head coach may replace weeks, so the Mile test and the 10k are found in the served plan, not at fixed dates
const mile = servedSession('the Mile test', (s) => s.tests?.includes('mile-time-trial') === true).date;
const tenK = servedSession('the 10k test', (s) => s.tests?.includes('run-10k') === true).date;
const fourHundred = servedSession('the 400 test', (s) => s.tests?.includes('run-400m') === true).date;
const longRun = servedSession('a long run with no test', (s) => s.title === 'Long run' && !s.tests?.length).date;

interface StoredSession {
	id: string;
	pending: 0 | 1;
	record: { kind?: 'session'; rpe?: number; splits?: (number | null)[] };
}

const localRecords = (page: Page) =>
	page.evaluate(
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
	);

const splits = (page: Page) => page.getByRole('group', { name: 'Splits' });
const split = (page: Page, name: string) => splits(page).getByRole('textbox', { name, exact: true });
const saveButton = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const effort = (page: Page, value: number) => page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: new RegExp(`^${value}(, planned)?$`) });

// why: a timed test opens on its timer; "Enter score" goes to the fields; a day with a warm-up step needs Finish first
async function sessionFields(page: Page, date: string): Promise<void> {
	await openOn(page, date, `/log/${date}`);
	await expect(page.locator('footer button').first()).toBeVisible();
	if ((await page.locator('header .title').textContent()) !== 'Session') await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await expect(page.locator('header .title')).toHaveText('Session');
	const enterScore = page.getByRole('button', { name: 'Enter score', exact: true });
	if ((await enterScore.count()) > 0) await enterScore.click();
}

test(`the Mile test (${mile}) takes four lap splits as typed digits, and keeps them through save, reload and sync, the saved line reading "Splits 1:31 · …" (rules out a lost split, a typed colon, a row without splits, or bare unlabelled times)`, async ({ page }, testInfo) => {
	await openOn(page, mile, '/sync');
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();

	await sessionFields(page, mile);
	await expect(splits(page).getByRole('textbox')).toHaveCount(4);
	for (const [i, name] of ['Lap 1', 'Lap 2', 'Lap 3', 'Lap 4'].entries()) await expect(splits(page).getByRole('textbox').nth(i)).toHaveAccessibleName(name);
	await captureEvidence(page, testInfo, 'splits-empty');

	for (const [name, digits] of [['Lap 1', '131'], ['Lap 2', '132'], ['Lap 3', '130'], ['Lap 4', '124']] as const) await split(page, name).pressSequentially(digits);
	await expect(split(page, 'Lap 1')).toHaveValue('1:31');
	await expect(split(page, 'Lap 4')).toHaveValue('1:24');
	await effort(page, 9).click();
	await captureEvidence(page, testInfo, 'splits-typed');

	await saveButton(page).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');
	await expect(page.getByTestId('split-summary')).toHaveText('Splits 1:31 · 1:32 · 1:30 · 1:24');
	await captureEvidence(page, testInfo, 'splits-saved');

	await page.reload();
	await expect(page.getByTestId('split-summary')).toHaveText('Splits 1:31 · 1:32 · 1:30 · 1:24');
	const [stored, ...others] = await localRecords(page);
	expect(others).toEqual([]);
	expect(stored?.record).toMatchObject({ kind: 'session', rpe: 9, splits: [91, 92, 90, 84] });

	await expect.poll(async () => (await localRecords(page)).map((r) => r.pending)).toEqual([0]);
	const [row] = await serverRows('session_logs', [stored!.id]);
	expect(row).toMatchObject({ id: stored!.id, rpe: 9 });
	expect(JSON.parse(String(row!.splits))).toEqual([91, 92, 90, 84]);
});

test(`an invalid split ('8:75') holds Save with "Fix the splits"; blank laps save as blanks (rules out saving a bad split or requiring every lap)`, async ({ page }) => {
	await sessionFields(page, mile);
	await effort(page, 8).click();
	await split(page, 'Lap 1').pressSequentially('131');
	await split(page, 'Lap 2').pressSequentially('875');
	await expect(split(page, 'Lap 2')).toHaveValue('8:75');
	await expect(split(page, 'Lap 2')).toHaveAttribute('aria-invalid', 'true');
	await expect(saveButton(page)).toBeDisabled();
	await expect(page.locator('#save-why')).toHaveText('Fix the splits');

	await split(page, 'Lap 2').fill('');
	await split(page, 'Lap 4').pressSequentially('124');
	await expect(saveButton(page)).toBeEnabled();
	await saveButton(page).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');
	const [stored] = await localRecords(page);
	expect(stored?.record.splits).toEqual([91, null, null, 84]);
});

test(`the 10k (${tenK}) asks for Mile 1-6 (rules out lap splits or a different count)`, async ({ page }) => {
	await sessionFields(page, tenK);
	const boxes = splits(page).getByRole('textbox');
	await expect(boxes).toHaveCount(6);
	for (const [i, name] of ['Mile 1', 'Mile 2', 'Mile 3', 'Mile 4', 'Mile 5', 'Mile 6'].entries()) await expect(boxes.nth(i)).toHaveAccessibleName(name);
});

test(`the 400 test (${fourHundred}), whose text says to record the 200 split, asks for one split, First 200, and saves it, the saved line reading "First 200 0:35" (rules out an asked-for split with no field, or a lone split that reads as the 400 time)`, async ({ page }) => {
	await sessionFields(page, fourHundred);
	const boxes = splits(page).getByRole('textbox');
	await expect(boxes).toHaveCount(1);
	await expect(boxes.first()).toHaveAccessibleName('First 200');
	await split(page, 'First 200').pressSequentially('35');
	await expect(split(page, 'First 200')).toHaveValue('0:35');
	await effort(page, 10).click();
	await saveButton(page).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');
	// why: a lone "0:35" on the saved screen read like the 400 time, so the split carries its label
	await expect(page.getByTestId('split-summary')).toHaveText('First 200 0:35');
	const [stored] = await localRecords(page);
	expect(stored?.record.splits).toEqual([35]);
});

test(`a long run with no split test (${longRun}) shows no Splits group (rules out splits on every run)`, async ({ page }) => {
	await sessionFields(page, longRun);
	await expect(page.getByRole('group', { name: 'Whole-day RPE' })).toBeVisible();
	await expect(splits(page)).toHaveCount(0);
	await expect(page.getByTestId('splits')).toHaveCount(0);
});
