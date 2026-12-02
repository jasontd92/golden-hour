import type { Locator, Page } from '@playwright/test';
import { disclosure, expect, openDisclosure, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

const pane = (page: Page) => page.getByRole('complementary', { name: 'Selected' });
const cell = (page: Page, name: RegExp) => page.getByRole('grid', { name: 'Weeks and days' }).getByRole('button', { name });
const markButton = (scope: Locator) => scope.getByRole('button', { name: 'Mark done', exact: true });

test('the Plan pane offers Mark done inside an opened past block and marks it Done with Undo, but not on a future day (rules out marks on the phone only, or on every day)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-02');
	await cell(page, /^Tue Dec 1, /).click();
	const summary = await openDisclosure(pane(page), /^Accessory/);
	const block = summary.locator('xpath=..');
	await expect(markButton(block)).toBeVisible();
	await expect(pane(page).getByRole('link', { name: /Mark done/ })).toHaveCount(0);
	await markButton(block).click();
	await expect(summary.getByRole('img', { name: 'Done' })).toBeVisible();
	await expect(block.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
	await captureEvidence(page, testInfo, 'plan-pane-mark-done');

	await cell(page, /^Fri Dec 4, /).click();
	const deadlift = (await openDisclosure(pane(page), /^Deadlift/)).locator('xpath=..');
	await expect(deadlift.getByText(/× \d/).first()).toBeVisible();
	await expect(markButton(deadlift)).toHaveCount(0);
	await expect(disclosure(pane(page), /^Deadlift/)).toBeVisible();
});
