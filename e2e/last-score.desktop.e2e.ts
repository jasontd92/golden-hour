import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

const pane = (page: Page) => page.getByRole('complementary', { name: 'Selected' });
const cell = (page: Page, name: RegExp) => page.getByRole('grid', { name: 'Weeks and days' }).getByRole('button', { name });

test("the desktop plan pane for Fran day reads 'Last 6:34 · 1 year ago', linked to Fran (rules out the line on phone pages only)", async ({ page }, testInfo) => {
	await openOn(page, '2026-12-01');
	await cell(page, /^Mon Dec 7, Squat \+ Fran/).click();
	await expect(pane(page).getByRole('link', { name: 'Last 6:34 · 1 year ago' })).toHaveAttribute('href', '/progress/benchmarks/fran');
	await captureEvidence(page, testInfo, 'pane-last-score');
});

test("the pane for Feb 27 (400 test + Grace) names both tests (rules out an unnamed 'Last' line)", async ({ page }) => {
	await openOn(page, '2026-12-01');
	await cell(page, /^Sat Feb 27, 400 test \+ Grace/).click();
	await expect(pane(page).getByText('400m run 1:05.42 · 2 years ago', { exact: true })).toBeVisible();
	await expect(pane(page).getByText('Grace 2:25 · 2 years ago', { exact: true })).toBeVisible();
});
