import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });

for (const [path, active] of [
	['/', 'Plan'],
	['/progress', 'Progress'],
	['/rules', 'Plan'],
	['/progress/benchmarks/fran', 'Progress']
] as const) {
	test(`desktop nav reads Plan and Progress and marks ${active} on ${path}`, async ({ page }) => {
		await openOn(page, '2026-12-07', path);
		// why: Rules and Sync sit in the nav's end slot as quiet links, not tabs; the tabs are the nav's own links
		await expect(nav(page).locator(':scope > a')).toHaveText(['Plan', 'Progress']);
		await expect(nav(page).getByRole('link', { name: active, exact: true })).toHaveAttribute('aria-current', 'page');
		await expect(nav(page).getByRole('link', { name: active, exact: true }).locator('svg.filled')).toHaveCount(1);
		await expect(nav(page).locator('svg.filled')).toHaveCount(1);
	});
}

test('desktop search is a field with a magnifier in the nav bar, and Enter selects the first result in the plan', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-07', '/');
	const field = nav(page).getByRole('searchbox', { name: 'Search this evolution' });
	await expect(nav(page).getByRole('search').locator('svg')).toBeVisible();
	await field.fill('Fran');
	await expect(page.getByRole('list', { name: 'Search results' }).getByRole('link').first()).toContainText('Fran');
	await captureEvidence(page, testInfo, 'desk-search');
	await field.press('Enter');
	await expect(page).toHaveURL(/#2026-12-07~1$/);
});

test('a pushed screen on desktop has a back control that returns to where it came from', async ({ page }) => {
	await openOn(page, '2026-12-07', '/progress/lifts');
	await page.getByRole('link', { name: /^Back squat/ }).click();
	await expect(page).toHaveURL(/\/progress\/lifts\/back-squat$/);
	await page.getByRole('link', { name: 'Back to Lifts' }).click();
	await expect(page).toHaveURL(/\/progress\/lifts$/);
});

test('desktop Plan and Progress both reach Rules and Sync from quiet links in the nav (rules out a destination with no path on desktop, or links that vanish on Progress)', async ({ page }) => {
	await openOn(page, '2026-12-07', '/');
	await nav(page).getByRole('link', { name: 'Rules', exact: true }).click();
	await expect(page).toHaveURL(/\/rules$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Rules', exact: true })).toBeVisible();
	await openOn(page, '2026-12-07', '/');
	await nav(page).getByRole('link', { name: 'Sync', exact: true }).click();
	await expect(page).toHaveURL(/\/sync$/);
	await openOn(page, '2026-12-07', '/progress');
	await nav(page).getByRole('link', { name: 'Rules', exact: true }).click();
	await expect(page).toHaveURL(/\/rules$/);
	await openOn(page, '2026-12-07', '/progress');
	await expect(nav(page).locator('a[href="/sync"]')).toBeVisible();
});
