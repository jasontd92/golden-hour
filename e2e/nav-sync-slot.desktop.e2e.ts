import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const rules = (page: Page) => nav(page).getByRole('link', { name: 'Rules', exact: true });
const rulesBox = async (page: Page) => {
	await expect(rules(page)).toBeVisible();
	return rules(page).boundingBox();
};

// why: DESIGN.md §1.8, a control that exists for the whole mode keeps its place; the sync slot beside Rules shows a glyph or the word Sync depending on sync state
test('at 1440 the nav Rules link keeps its exact box whether sync is synced or a set is pending, on /week, /progress and /sync (rules out a sync slot that changes width and shifts Rules)', async ({ page }) => {
	await openOn(page, '2026-12-07', '/week');
	const home = await rulesBox(page);
	for (const path of ['/progress', '/sync']) {
		await page.goto(path);
		expect(await rulesBox(page), `synced ${path}`).toEqual(home);
	}

	// why: a set logged with no sync token stays pending, as in e2e/navigation.e2e.ts
	await page.goto('/log/2026-12-07');
	await page.getByRole('button', { name: 'Done' }).first().click();
	await expect(page.getByTestId('saved').or(page.getByRole('img', { name: /sets done/ })).first()).toBeVisible();

	for (const path of ['/week', '/progress', '/sync', '/week']) {
		await page.goto(path);
		if (path !== '/sync') await expect(nav(page).getByRole('link', { name: 'Not synced' }), `pending ${path} shows the glyph`).toBeVisible();
		expect(await rulesBox(page), `pending ${path}`).toEqual(home);
	}
});
