import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { serverRows } from './server-db.ts';
import { e2eSyncToken } from './sync-env.ts';

const longRun = '2027-01-16';

interface StoredSession {
	id: string;
	pending: 0 | 1;
	record: { kind?: 'session'; rpe?: number; run?: { distanceMi?: number; seconds?: number } };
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

const distance = (page: Page) => page.getByRole('textbox', { name: 'Distance' });
const duration = (page: Page) => page.getByRole('textbox', { name: 'Duration' });
const pace = (page: Page) => page.getByTestId('pace');
const saveButton = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const effort = (page: Page, value: number) => page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: new RegExp(`^${value}(, planned)?$`) });

test('the long run takes distance and time, shows the pace, and keeps all three through save, reload and sync (rules out typed pace, a lost field, or a row without the run)', async ({ page }, testInfo) => {
	await openOn(page, longRun, '/sync');
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();

	await page.goto(`/log/${longRun}`);
	await expect(page.getByText('Sat · Long run')).toBeVisible();
	await expect(distance(page)).toBeVisible();
	await expect(duration(page)).toBeVisible();
	await expect(pace(page)).toHaveText('');
	await expect(page.getByRole('textbox', { name: /pace/i })).toHaveCount(0);
	await captureEvidence(page, testInfo, 'run-fields-empty');

	await distance(page).fill('6.5');
	await expect(pace(page)).toHaveText('');
	await duration(page).pressSequentially('10421');
	await expect(duration(page)).toHaveValue('1:04:21');
	await expect(pace(page)).toHaveText('Pace 9:54 min/mi');
	await effort(page, 4).click();
	await captureEvidence(page, testInfo, 'run-fields-pace');

	await saveButton(page).click();
	const saved = page.getByTestId('saved');
	await expect(saved).toContainText('Session saved');
	await expect(page.getByTestId('run-summary')).toHaveText('6.5 mi · 1:04:21 · 9:54 min/mi');
	await captureEvidence(page, testInfo, 'run-fields-saved');

	await page.reload();
	await expect(page.getByTestId('run-summary')).toHaveText('6.5 mi · 1:04:21 · 9:54 min/mi');
	const [stored, ...others] = await localRecords(page);
	expect(others).toEqual([]);
	expect(stored?.record).toMatchObject({ kind: 'session', rpe: 4, run: { distanceMi: 6.5, seconds: 3861 } });

	await expect.poll(async () => (await localRecords(page)).map((r) => r.pending)).toEqual([0]);
	const [row] = await serverRows('session_logs', [stored!.id]);
	expect(row).toMatchObject({ id: stored!.id, rpe: 4, run_distance_mi: 6.5, run_seconds: 3861 });
});

test('a bad distance holds Save with its reason, and a run saves on RPE alone (rules out a required GPS field)', async ({ page }) => {
	await openOn(page, longRun, `/log/${longRun}`);
	await effort(page, 3).click();
	await distance(page).fill('5.555');
	await expect(saveButton(page)).toBeDisabled();
	await expect(page.locator('#save-why')).toHaveText('Fix the distance');
	await distance(page).fill('');
	await expect(saveButton(page)).toBeEnabled();
	await saveButton(page).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');
	await expect(page.getByTestId('run-summary')).toHaveCount(0);
	const [stored] = await localRecords(page);
	expect(stored?.record).not.toHaveProperty('run');
});

test('the Distance field names its unit to assistive tech: "Distance in miles" (rules out a unit only drawn beside the field)', async ({ page }) => {
	await openOn(page, longRun, `/log/${longRun}`);
	await expect(distance(page)).toHaveAccessibleName('Distance in miles');
});

test('a day without a run block shows no run fields (rules out distance and time on a lifting day)', async ({ page }) => {
	await openOn(page, '2026-12-01', '/log/2026-12-01');
	await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByRole('group', { name: 'Whole-day RPE' })).toBeVisible();
	await expect(page.getByTestId('run-fields')).toHaveCount(0);
	await expect(distance(page)).toHaveCount(0);
});
